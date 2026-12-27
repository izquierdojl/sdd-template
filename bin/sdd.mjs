#!/usr/bin/env node
// Instala OpenSpec en un proyecto y genera los comandos os-* para cada agente.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = 'sdd.config.yaml';
const MARK = '<!-- generado por sdd-template: no editar, usar "sdd sync" -->';
const WORKFLOWS = ['explore', 'propose', 'apply', 'verify', 'archive', 'sync'];
const COMMAND_DIR = { claude: '.claude/commands', opencode: '.opencode/commands' };

const warn = (msg) => console.warn(`AVISO: ${msg}`);
const fail = (msg) => { console.error(`ERROR: ${msg}`); process.exit(1); };
const read = (file) => fs.readFileSync(file, 'utf8');
function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}

function loadConfig(project) {
  const local = path.join(project, CONFIG);
  const file = fs.existsSync(local) ? local : path.join(ROOT, CONFIG);
  const cfg = YAML.parse(read(file));
  if (!Array.isArray(cfg?.tools) || !cfg.tools.length) fail(`${file}: falta "tools"`);
  for (const tool of cfg.tools) {
    if (!COMMAND_DIR[tool]) fail(`${file}: agente no soportado "${tool}" (claude, opencode)`);
  }
  const tiers = new Set(Object.values(cfg.phases ?? {}).map((p) => p.model));
  if (cfg.session) tiers.add(cfg.session);
  for (const [name, phase] of Object.entries(cfg.phases ?? {})) {
    if (!fs.existsSync(path.join(ROOT, 'templates', `os-${name}.md`))) fail(`fase desconocida "${name}"`);
    if (!['clean', 'current'].includes(phase.context)) fail(`fase "${name}": context debe ser clean o current`);
  }
  for (const tier of tiers) {
    for (const tool of cfg.tools) {
      if (!cfg.models?.[tier]?.[tool]) fail(`falta models.${tier}.${tool}`);
    }
  }
  return cfg;
}

// OpenSpec guarda el perfil como ajuste global del usuario. Se usa una carpeta
// temporal para no tocarlo y para que todo el equipo genere lo mismo.
function withOpenSpec(cfg, fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-'));
  const env = { ...process.env, XDG_CONFIG_HOME: tmp };
  if (cfg.openspec?.telemetry === false) env.OPENSPEC_TELEMETRY = '0';
  const run = (args, opts = {}) => execFileSync('openspec', args, { env, encoding: 'utf8', ...opts });
  try {
    let version;
    try {
      version = run(['--version']).trim();
    } catch {
      fail(`no encuentro "openspec". Instaladlo con: npm install -g @fission-ai/openspec@${cfg.openspec?.version ?? 'latest'}`);
    }
    if (cfg.openspec?.version && version !== cfg.openspec.version) {
      warn(`openspec ${version} instalado; la plantilla se probó con ${cfg.openspec.version}`);
    }
    run(['config', 'set', 'profile', 'custom']);
    run(['config', 'set', 'workflows', JSON.stringify(WORKFLOWS)]);
    fn(run);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function render(tool, name, phase, cfg) {
  const source = read(path.join(ROOT, 'templates', `os-${name}.md`));
  const [, front, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = YAML.parse(front);
  const model = cfg.models[phase.model][tool];
  const clean = phase.context === 'clean';
  const header = tool === 'claude'
    ? {
        description: meta.description,
        'argument-hint': meta['argument-hint'],
        model,
        ...(clean && { context: 'fork' }),
        'disable-model-invocation': true,
      }
    : { description: meta.description, model, subagent: clean };
  return `---\n${YAML.stringify(header, { lineWidth: 0 })}---\n${MARK}\n${body}`;
}

function generate(project, cfg) {
  for (const [tool, dir] of Object.entries(COMMAND_DIR)) {
    const wanted = new Set();
    if (cfg.tools.includes(tool)) {
      for (const [name, phase] of Object.entries(cfg.phases)) {
        const file = path.join(project, dir, `os-${name}.md`);
        wanted.add(file);
        if (fs.existsSync(file) && !read(file).includes(MARK)) {
          warn(`${path.relative(project, file)} existe y no es de la plantilla; no se sobrescribe`);
          continue;
        }
        write(file, render(tool, name, phase, cfg));
      }
    }
    // Borra comandos generados antes que ya no estén en la configuración
    const full = path.join(project, dir);
    if (!fs.existsSync(full)) continue;
    for (const entry of fs.readdirSync(full)) {
      const file = path.join(full, entry);
      if (/^os-.*\.md$/.test(entry) && !wanted.has(file) && read(file).includes(MARK)) fs.rmSync(file);
    }
  }
}

function setSessionModel(project, cfg) {
  if (!cfg.session) return;
  const files = { claude: '.claude/settings.json', opencode: 'opencode.json' };
  for (const tool of cfg.tools) {
    let model = cfg.models[cfg.session][tool];
    if (tool === 'opencode') model = model.split('#')[0]; // el modelo por defecto no admite variante
    const file = path.join(project, files[tool]);
    if (tool === 'opencode' && fs.existsSync(`${file}c`)) {
      warn(`existe opencode.jsonc; añadid a mano: "model": "${model}"`);
      continue;
    }
    let json = tool === 'opencode' ? { $schema: 'https://opencode.ai/config.json' } : {};
    if (fs.existsSync(file)) {
      try {
        json = JSON.parse(read(file));
      } catch {
        warn(`${files[tool]} no es JSON válido; añadid a mano: "model": "${model}"`);
        continue;
      }
    }
    if (json.model === model) continue;
    if (json.model) console.log(`${files[tool]}: model ${json.model} -> ${model}`);
    write(file, `${JSON.stringify({ ...json, model }, null, 2)}\n`);
  }
}

function addProjectContext(project, cfg) {
  const file = path.join(project, 'openspec/config.yaml');
  if (!cfg.projectContext || !fs.existsSync(file)) return;
  const text = read(file);
  if (YAML.parse(text)?.context) return;
  const block = YAML.stringify({ context: cfg.projectContext }, { lineWidth: 0 });
  write(file, `${text.trimEnd()}\n\n${block}`);
}

function install(command, project) {
  if (!fs.existsSync(project) || !fs.statSync(project).isDirectory()) fail(`no existe la carpeta ${project}`);
  if (project === ROOT) fail('indicad la carpeta del proyecto, no la de la plantilla');
  const cfg = loadConfig(project);
  const initialized = fs.existsSync(path.join(project, 'openspec/config.yaml'));
  if (command === 'sync' && !initialized) fail('el proyecto no está inicializado: usad "sdd init"');

  withOpenSpec(cfg, (run) => {
    const args = command === 'init'
      ? ['init', '--tools', cfg.tools.join(','), '--profile', 'custom', '--scope', 'project', '--no-animation',
         ...(cfg.openspec?.language ? ['--language', cfg.openspec.language] : []), project]
      : ['update', project];
    run(args, { stdio: 'inherit' });
  });

  const local = path.join(project, CONFIG);
  if (!fs.existsSync(local)) fs.copyFileSync(path.join(ROOT, CONFIG), local);
  generate(project, cfg);
  setSessionModel(project, cfg);
  addProjectContext(project, cfg);
  console.log(`\nListo. Comandos: ${Object.keys(cfg.phases).map((p) => `/os-${p}`).join(' ')}`);
}

const [command, dir = '.'] = process.argv.slice(2);
if (command === 'init' || command === 'sync') install(command, path.resolve(dir));
else {
  console.log('Uso: sdd init [proyecto]   instala OpenSpec y los comandos\n     sdd sync [proyecto]   regenera tras cambiar sdd.config.yaml o actualizar OpenSpec');
  process.exit(command ? 1 : 0);
}
