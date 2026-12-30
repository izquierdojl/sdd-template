#!/usr/bin/env node
// Instala OpenSpec en un proyecto y genera los comandos os-* para cada agente.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import spawn from 'cross-spawn';
import YAML from 'yaml';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = 'sdd.config.yaml';
const MARK = '<!-- generado por sdd-template: no editar, usar "sdd sync" -->';
const WORKFLOWS = ['explore', 'propose', 'apply', 'verify', 'archive', 'sync'];
const SKILLS = ['apply-change', 'archive-change', 'explore', 'propose', 'sync-specs', 'verify-change'];
const COMMAND_DIR = { claude: '.claude/commands', opencode: '.opencode/commands' };

const warn = (msg) => console.warn(`AVISO: ${msg}`);
const fail = (msg) => { console.error(`ERROR: ${msg}`); process.exit(1); };
const read = (file) => fs.readFileSync(file, 'utf8');
// Con git en Windows las plantillas pueden llegar con CRLF
const readTemplate = (file) => read(file).replace(/\r\n/g, '\n');
function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
}
// openspec y opencode son ".cmd" en Windows y execFileSync no los ejecuta
function exec(command, args, opts) {
  const result = spawn.sync(command, args, { encoding: 'utf8', stdio: 'pipe', ...opts });
  if (result.error) throw result.error;
  if (result.status !== 0) throw Object.assign(new Error(`${command} ha terminado con error`), result);
  return result.stdout;
}

// El modelo es un nivel de "models" o un modelo por agente: { claude: ..., opencode: ... }
const modelFor = (cfg, model, tool) => (typeof model === 'object' ? model?.[tool] : cfg.models?.[model]?.[tool]);

// "context" es el formato anterior: clean = subagente
const isSubagent = (phase) => phase.subagent ?? phase.context === 'clean';

// Modelos que usan las fases y la sesión
const usedModels = (cfg) => [
  ...Object.entries(cfg.phases ?? {}).map(([name, p]) => [`phases.${name}.model`, p.model]),
  ...(cfg.session ? [['session', cfg.session]] : []),
];

function loadConfig(project, tools) {
  const local = path.join(project, CONFIG);
  const file = fs.existsSync(local) ? local : path.join(ROOT, CONFIG);
  const cfg = YAML.parse(read(file));
  if (tools) cfg.tools = tools;
  if (!Array.isArray(cfg?.tools) || !cfg.tools.length) fail(`${file}: falta "tools"`);
  for (const tool of cfg.tools) {
    if (!COMMAND_DIR[tool]) fail(`${file}: agente no soportado "${tool}" (claude, opencode)`);
  }
  for (const [name, phase] of Object.entries(cfg.phases ?? {})) {
    if (!fs.existsSync(path.join(ROOT, 'templates', `os-${name}.md`))) fail(`fase desconocida "${name}"`);
    if (phase.subagent !== undefined && phase.context !== undefined) fail(`fase "${name}": quitad "context", ya está "subagent"`);
    if (phase.context === undefined) {
      if (typeof phase.subagent !== 'boolean') fail(`fase "${name}": subagent debe ser true o false`);
    } else if (!['clean', 'current'].includes(phase.context)) fail(`fase "${name}": context debe ser clean o current`);
  }
  for (const [key, model] of usedModels(cfg)) {
    for (const tool of cfg.tools) {
      const value = modelFor(cfg, model, tool);
      if (typeof value === 'string' && value) {
        if (tool === 'claude' && value.startsWith('opencode')) warn(`${key}: "${value}" no es un modelo de Claude Code`);
        continue;
      }
      fail(typeof model === 'object' ? `falta ${key}.${tool}` : `falta models.${model}.${tool} (usado en ${key})`);
    }
  }
  if (!Array.isArray(cfg.claudeAllow ?? [])) fail(`${file}: "claudeAllow" debe ser una lista`);
  return cfg;
}

// En Windows, Claude Code puede usar PowerShell en lugar de Bash
const shellRules = (command, powershell = process.platform === 'win32') =>
  [`Bash(${command})`, ...(powershell ? [`PowerShell(${command})`] : [])];

// Un proyecto compartido que ya tiene las reglas de PowerShell las conserva al sincronizar
// desde Linux, para que los ficheros no cambien según quién ejecute "sync"
function usesPowerShell(project) {
  const file = path.join(project, '.claude/settings.json');
  return process.platform === 'win32' || (fs.existsSync(file) && read(file).includes('PowerShell(openspec *)'));
}

// Sin estos permisos Claude Code pregunta (o deniega, con -p) al cargar la skill de cada fase
const claudeAllow = (cfg, project) => [
  ...SKILLS.map((s) => `Skill(openspec-${s})`),
  ...shellRules('openspec *', usesPowerShell(project)),
  ...(cfg.claudeAllow ?? []),
];

// OpenCode usa otro modelo sin avisar cuando el configurado no existe
function checkOpenCodeModels(cfg) {
  if (!cfg.tools.includes('opencode')) return;
  let available;
  try {
    available = exec('opencode', ['models'], { timeout: 20000 }).split(/\s+/);
  } catch {
    warn('no se han podido comprobar los modelos de OpenCode (opencode models)');
    return;
  }
  const checked = new Set();
  for (const [key, value] of usedModels(cfg)) {
    const model = modelFor(cfg, value, 'opencode').split('#')[0];
    if (checked.has(model)) continue;
    checked.add(model);
    if (!available.includes(model)) {
      const origin = typeof value === 'object' ? `${key}.opencode` : `models.${value}.opencode`;
      warn(`OpenCode no tiene el modelo "${model}" (${origin}) y usaría otro sin avisar`);
    }
  }
}

// OpenSpec guarda el perfil como ajuste global del usuario. Se usa una carpeta
// temporal para no tocarlo y para que todo el equipo genere lo mismo.
function withOpenSpec(cfg, fn) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-'));
  const env = { ...process.env, XDG_CONFIG_HOME: tmp };
  if (cfg.openspec?.telemetry === false) env.OPENSPEC_TELEMETRY = '0';
  const run = (args) => exec('openspec', args, { env });
  try {
    let version;
    try {
      version = run(['--version']).trim();
    } catch {
      fail(`no encuentro "openspec". Instaladlo con: npm install -g @fission-ai/openspec@${cfg.openspec?.version ?? 'latest'}`);
    }
    const wanted = cfg.openspec?.version ?? 'latest';
    if (wanted !== 'latest' && version !== wanted) {
      warn(`openspec ${version} instalado; ${CONFIG} pide ${wanted}`);
    }
    run(['config', 'set', 'profile', 'custom']);
    run(['config', 'set', 'workflows', JSON.stringify(WORKFLOWS)]);
    fn(run);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function render(tool, template, phase, cfg, allow) {
  const source = readTemplate(path.join(ROOT, 'templates', template));
  const [, front, body] = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const meta = YAML.parse(front);
  const model = modelFor(cfg, phase.model, tool);
  const subagent = isSubagent(phase);
  const header = tool === 'claude'
    ? {
        description: meta.description,
        'argument-hint': meta['argument-hint'],
        model,
        // background: false = esperar al subagente, para no lanzar verify antes de que acabe apply
        ...(subagent && { context: 'fork', background: false }),
        'allowed-tools': allow,
        'disable-model-invocation': true,
      }
    : { description: meta.description, model, subagent };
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
        write(file, render(tool, `os-${name}.md`, phase, cfg, claudeAllow(cfg, project)));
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

// /os-init tiene que existir antes que el proyecto: se instala en los comandos
// globales del usuario, con la ruta de esta copia de la plantilla.
function setup() {
  const cfg = loadConfig(ROOT);
  // Con "/" la ruta sirve igual en Bash, PowerShell y cmd
  const sdd = `node "${path.join(ROOT, 'bin/sdd.mjs').replaceAll(path.sep, '/')}"`;
  const dirs = {
    claude: path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), 'commands'),
    opencode: path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'opencode/commands'),
  };
  for (const tool of cfg.tools) {
    const file = path.join(dirs[tool], 'os-init.md');
    if (fs.existsSync(file) && !read(file).includes('generado por sdd-template')) {
      warn(`${file} existe y no es de la plantilla; no se sobrescribe`);
      continue;
    }
    const phase = { model: 'low', subagent: false };
    const text = render(tool, 'global/os-init.md', phase, cfg, shellRules(`${sdd} init *`));
    write(file, text.replaceAll('{{sdd}}', sdd).replace('"sdd sync"', '"sdd setup"'));
    console.log(`Instalado /os-init para ${tool}: ${file}`);
  }
}

function setSessionModel(project, cfg) {
  if (!cfg.session) return;
  const files = { claude: '.claude/settings.json', opencode: 'opencode.json' };
  for (const tool of cfg.tools) {
    let model = modelFor(cfg, cfg.session, tool);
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

function setClaudePermissions(project, cfg) {
  if (!cfg.tools.includes('claude')) return;
  const file = path.join(project, '.claude/settings.json');
  let json = {};
  if (fs.existsSync(file)) {
    try {
      json = JSON.parse(read(file));
    } catch {
      warn('.claude/settings.json no es JSON válido; no se añaden los permisos');
      return;
    }
  }
  const current = json.permissions?.allow ?? [];
  const missing = claudeAllow(cfg, project).filter((rule) => !current.includes(rule));
  if (!missing.length) return;
  json.permissions = { ...json.permissions, allow: [...current, ...missing] };
  write(file, `${JSON.stringify(json, null, 2)}\n`);
}

function addProjectContext(project, cfg, firstTime) {
  const file = path.join(project, 'openspec/config.yaml');
  if (!cfg.projectContext || !fs.existsSync(file)) return;
  const doc = YAML.parseDocument(read(file));
  // Con "language", OpenSpec ya crea un "context": en la primera instalación se amplía
  const current = doc.get('context');
  if (current && !firstTime) return;
  doc.set('context', current ? `${current.trimEnd()}\n${cfg.projectContext}` : cfg.projectContext);
  write(file, doc.toString({ lineWidth: 0 }));
}

// Git en Windows puede dejar los enlaces de .claude/skills como ficheros de texto con
// la ruta dentro. Solo esos se cambian por una copia; los enlaces que funcionan no se tocan.
function repairSkillLinks(project) {
  const dir = path.join(project, '.claude/skills');
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const skill = path.join(dir, name);
    const source = path.join(project, '.agents/skills', name);
    if (!name.startsWith('openspec') || !fs.lstatSync(skill).isFile() || !fs.existsSync(source)) continue;
    if (!read(skill).startsWith('../../.agents/skills/')) continue;
    fs.unlinkSync(skill);
    fs.cpSync(source, skill, { recursive: true });
  }
}

// Copia una carpeta de templates/ sin sobrescribir nada. "gitignore", "gitattributes"
// y "github" van sin punto para que no actúen sobre este repositorio.
function copyMissing(name, project) {
  const from = path.join(ROOT, 'templates', name);
  for (const entry of fs.readdirSync(from, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const source = path.join(entry.parentPath, entry.name);
    const target = path.join(project, path.relative(from, source).replace(/^git(ignore$|attributes$|hub(?=[\\/]))/, '.git$1'));
    if (fs.existsSync(target)) continue;
    write(target, readTemplate(source).replaceAll('{{name}}', packageName(project)));
  }
}

const packageName = (project) =>
  path.basename(project).toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^[-._]+/, '') || 'proyecto';

function gitInit(project) {
  try {
    execFileSync('git', ['rev-parse', '--git-dir'], { cwd: project, stdio: 'pipe' });
  } catch {
    try {
      execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: project, stdio: 'pipe' });
      console.log('Repositorio git creado (rama main)');
    } catch {
      warn('no se ha podido ejecutar "git init"');
    }
  }
}

function install(command, project, { tools, stack }) {
  if (project === ROOT) fail('indicad la carpeta del proyecto, no la de la plantilla');
  if (project === os.homedir()) fail('no se puede iniciar en la carpeta personal: abrid la del proyecto');
  const exists = fs.existsSync(project);
  if (exists && !fs.statSync(project).isDirectory()) fail(`${project} no es una carpeta`);
  const local = path.join(project, CONFIG);
  const initialized = fs.existsSync(path.join(project, 'openspec/config.yaml'));
  if (command === 'sync' && !initialized) fail('el proyecto no está inicializado: usad "sdd init"');
  if (tools && fs.existsSync(local)) fail(`el proyecto ya tiene ${CONFIG}: cambiad "tools" ahí y usad "sdd sync"`);
  const cfg = loadConfig(project, tools);
  // El agente puede haber creado .claude u .opencode antes de ejecutar /os-init
  const isNew = !exists || fs.readdirSync(project).every((f) => ['.git', '.claude', '.opencode'].includes(f));
  if (stack && !isNew) fail('--stack solo se puede usar en una carpeta nueva o vacía');

  withOpenSpec(cfg, (run) => {
    fs.mkdirSync(project, { recursive: true });
    if (command === 'init') gitInit(project);
    repairSkillLinks(project); // antes de que OpenSpec los lea
    const args = command === 'init'
      ? ['init', '--tools', cfg.tools.join(','), '--profile', 'custom', '--scope', 'project', '--no-animation',
         ...(cfg.openspec?.language ? ['--language', cfg.openspec.language] : []), project]
      : ['update', project];
    // Su salida recomienda comandos distintos a los os-*: solo se muestra si falla
    try {
      run(args);
    } catch (error) {
      fail(`openspec ${args[0]} ha fallado:\n${error.stdout ?? ''}${error.stderr ?? error.message}`);
    }
  });

  if (!fs.existsSync(local)) {
    const text = read(path.join(ROOT, CONFIG));
    write(local, tools ? text.replace(/^tools:.*$/m, `tools: [${tools.join(', ')}]`) : text);
  }
  if (stack) copyMissing(stack, project);
  if (isNew) copyMissing('base', project);
  generate(project, cfg);
  setSessionModel(project, cfg);
  setClaudePermissions(project, cfg);
  addProjectContext(project, cfg, !initialized);
  checkOpenCodeModels(cfg);

  console.log(`\nListo: ${project}`);
  for (const [name, phase] of Object.entries(cfg.phases)) {
    const models = cfg.tools.map((tool) => modelFor(cfg, phase.model, tool)).join(' | ');
    console.log(`  /os-${name.padEnd(8)} ${models}  (${isSubagent(phase) ? 'subagente, contexto limpio' : 'sesión actual'})`);
  }
  if (stack) console.log('\nSiguiente paso: npm install && npm test');
}

const USAGE = `Uso: sdd init [proyecto] [opciones]   crea la carpeta si no existe e instala OpenSpec y los comandos
     sdd sync [proyecto]              regenera tras cambiar ${CONFIG} o actualizar OpenSpec
     sdd setup                        instala el comando global /os-init (una vez por equipo)

Opciones de init:
  --tools claude,opencode   agentes del proyecto (por defecto, los de ${CONFIG})
  --stack node              añade un esqueleto Node.js + TypeScript + MariaDB (solo carpeta nueva)`;

let args;
try {
  args = parseArgs({
    allowPositionals: true,
    options: { help: { type: 'boolean', short: 'h' }, tools: { type: 'string' }, stack: { type: 'string' } },
  });
} catch (error) {
  fail(`${error.message}\n\n${USAGE}`);
}
const { values, positionals: [command, dir = '.', ...rest] } = args;
if (values.help || !command) console.log(USAGE);
else if (command === 'setup' && process.argv.length === 3) setup();
else if (!['init', 'sync'].includes(command) || rest.length) fail(`orden no válida\n\n${USAGE}`);
else if (command === 'sync' && (values.tools || values.stack)) fail('--tools y --stack son solo para init');
else if (values.stack && values.stack !== 'node') fail(`stack no soportado "${values.stack}" (node)`);
else {
  const tools = values.tools?.split(',').map((t) => t.trim()).filter(Boolean);
  install(command, path.resolve(dir), { tools, stack: values.stack });
}
