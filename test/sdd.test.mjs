// Requiere "openspec" en el PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(import.meta.dirname, '../bin/sdd.mjs');
const run = (...args) => execFileSync('node', [cli, ...args], { encoding: 'utf8', stdio: 'pipe' });

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('init y sync', (t) => {
  const dir = tmpDir(t);
  const file = (p) => path.join(dir, p);
  const text = (p) => fs.readFileSync(file(p), 'utf8');
  fs.writeFileSync(file('opencode.json'), '{"autoupdate": false}');

  run('init', dir);
  assert.match(text('.claude/commands/os-apply.md'), /model: sonnet\ncontext: fork\nbackground: false/);
  assert.doesNotMatch(text('.claude/commands/os-propose.md'), /context:/);
  assert.match(text('.opencode/commands/os-verify.md'), /subagent: true/);
  assert.equal(JSON.parse(text('opencode.json')).autoupdate, false);
  assert.equal(JSON.parse(text('.claude/settings.json')).model, 'opus');
  // En Linux OpenSpec enlaza las skills; en Windows las copia
  assert.equal(fs.lstatSync(file('.claude/skills/openspec-verify-change')).isSymbolicLink(), process.platform !== 'win32');
  assert.match(text('openspec/config.yaml'), /Language: Spanish[\s\S]*MariaDB/);
  assert.match(text('.claude/commands/os-apply.md'), /allowed-tools:[\s\S]*Skill\(openspec-apply-change\)/);
  assert.ok(!fs.existsSync(file('AGENTS.md'))); // proyecto existente: no se añade la base

  // Cambiar el modelo y quitar una fase; no tocar ficheros propios del usuario
  fs.writeFileSync(file('.opencode/commands/os-explore.md'), 'mío\n');
  const cfg = text('sdd.config.yaml')
    .replace('apply:   { model: medium', 'apply:   { model: high')
    .replace(/^ {2}archive:.*\n/m, '');
  fs.writeFileSync(file('sdd.config.yaml'), cfg);
  run('sync', dir);
  assert.match(text('.claude/commands/os-apply.md'), /model: opus/);
  assert.ok(!fs.existsSync(file('.claude/commands/os-archive.md')));
  assert.equal(text('.opencode/commands/os-explore.md'), 'mío\n');
  assert.ok(fs.existsSync(file('.claude/skills/openspec-verify-change/SKILL.md')));
  assert.equal(text('openspec/config.yaml').match(/^context:/gm).length, 1);

  run('init', dir); // repetir init no rompe nada

  // Un enlace que git en Windows ha dejado como fichero de texto se repara
  const skill = file('.claude/skills/openspec-explore');
  fs.rmSync(skill, { recursive: true });
  fs.writeFileSync(skill, '../../.agents/skills/openspec-explore');
  run('sync', dir);
  assert.ok(fs.existsSync(path.join(skill, 'SKILL.md')));
});

test('proyecto nuevo solo con Claude Code y esqueleto', (t) => {
  const dir = path.join(tmpDir(t), 'sub', 'Mi App');
  const text = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  run('init', dir, '--tools', 'claude', '--stack', 'node');
  for (const p of ['.git', '.gitignore', '.gitattributes', 'AGENTS.md', 'CLAUDE.md', 'tsconfig.json', '.env.example', '.github/workflows/ci.yml']) {
    assert.ok(fs.existsSync(path.join(dir, p)), p);
  }
  assert.equal(JSON.parse(text('package.json')).name, 'mi-app');
  assert.match(text('.git/HEAD'), /refs\/heads\/main/); // la CI del esqueleto escucha main
  assert.match(text('sdd.config.yaml'), /^tools: \[claude\]$/m);
  assert.ok(!fs.existsSync(path.join(dir, '.opencode')));
  assert.ok(!fs.existsSync(path.join(dir, 'opencode.json')));
  run('sync', dir);
  assert.ok(!fs.existsSync(path.join(dir, '.opencode')));
  assert.throws(() => run('init', dir, '--stack', 'node'), /nueva o vacía/);
});

test('conserva los permisos existentes sin duplicar', (t) => {
  const dir = tmpDir(t);
  const settings = path.join(dir, '.claude/settings.json');
  fs.mkdirSync(path.dirname(settings));
  fs.writeFileSync(settings, '{"permissions":{"allow":["Bash(ls *)"],"deny":["Read(.env)"]}}');
  run('init', dir, '--tools', 'claude');
  const first = fs.readFileSync(settings, 'utf8');
  run('sync', dir);
  assert.equal(fs.readFileSync(settings, 'utf8'), first);
  const { permissions } = JSON.parse(first);
  assert.equal(permissions.allow[0], 'Bash(ls *)');
  assert.ok(permissions.allow.includes('Bash(openspec *)'));
  const windows = process.platform === 'win32';
  assert.equal(permissions.allow.includes('PowerShell(openspec *)'), windows);

  // Reglas añadidas desde Windows: un sync posterior en cualquier sistema las conserva
  permissions.allow.push('PowerShell(openspec *)');
  fs.writeFileSync(settings, JSON.stringify({ permissions }));
  run('sync', dir);
  assert.match(fs.readFileSync(path.join(dir, '.claude/commands/os-apply.md'), 'utf8'), /PowerShell\(openspec \*\)/);
  assert.deepEqual(permissions.deny, ['Read(.env)']);
});

test('avisa si OpenCode no tiene un modelo', (t) => {
  const dir = tmpDir(t);
  const bin = path.join(dir, 'bin');
  fs.mkdirSync(bin);
  if (process.platform === 'win32') fs.writeFileSync(path.join(bin, 'opencode.cmd'), '@echo claude-agent/opus\r\n');
  else fs.writeFileSync(path.join(bin, 'opencode'), '#!/bin/sh\necho claude-agent/opus\n', { mode: 0o755 });
  // En Windows la variable se llama "Path"
  const key = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH');
  const { status, stderr } = spawnSync('node', [cli, 'init', path.join(dir, 'p')], {
    encoding: 'utf8', env: { ...process.env, [key]: `${bin}${path.delimiter}${process.env[key]}` },
  });
  assert.equal(status, 0);
  assert.match(stderr, /no tiene el modelo "claude-agent\/sonnet"/);
  assert.doesNotMatch(stderr, /no tiene el modelo "claude-agent\/opus"/);
});

test('modelo por fase, mezcla de proveedores y subagent', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, 'sdd.config.yaml');
  const text = (p) => fs.readFileSync(path.join(dir, p), 'utf8');
  run('init', dir);
  const config = (apply) => fs.writeFileSync(file, text('sdd.config.yaml').replace(/^ {2}apply:.*$/m, `  apply: ${apply}`));
  config('{ model: { claude: haiku, opencode: opencode-go/glm-5.4 }, subagent: false }');
  run('sync', dir);
  assert.match(text('.claude/commands/os-apply.md'), /model: haiku/);
  assert.doesNotMatch(text('.claude/commands/os-apply.md'), /context: fork/);
  assert.match(text('.opencode/commands/os-apply.md'), /model: opencode-go\/glm-5.4\nsubagent: false/);
  config('{ model: medium, context: clean }'); // formato anterior
  run('sync', dir);
  assert.match(text('.claude/commands/os-apply.md'), /context: fork/);
  config('{ model: medium, subagent: si }');
  assert.throws(() => run('sync', dir), /true o false/);
  config('{ model: medium, subagent: true, context: clean }');
  assert.throws(() => run('sync', dir), /quitad "context"/);
  config('{ model: { claude: haiku }, subagent: true }');
  assert.throws(() => run('sync', dir), /falta phases\.apply\.model\.opencode/);
  config('{ model: enorme, subagent: true }');
  assert.throws(() => run('sync', dir), /falta models\.enorme\.claude/);
});

test('versión de OpenSpec: latest no avisa, una fijada sí', (t) => {
  const dir = tmpDir(t);
  const file = path.join(dir, 'sdd.config.yaml');
  const sync = () => spawnSync('node', [cli, 'sync', dir], { encoding: 'utf8' }).stderr;
  run('init', dir, '--tools', 'claude');
  assert.match(fs.readFileSync(file, 'utf8'), /^ {2}version: latest/m);
  assert.doesNotMatch(sync(), /openspec .* instalado/);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('version: latest', 'version: "0.0.1"'));
  assert.match(sync(), /pide 0\.0\.1/);
});

test('ayuda y errores', (t) => {
  const dir = path.join(tmpDir(t), 'nuevo');
  assert.match(run('--help'), /Uso: sdd init/);
  assert.throws(() => run('otra'), /orden no válida/);
  assert.throws(() => run('init', dir, '--nada'), /Uso:/);
  assert.throws(() => run('init', dir, '--tools', 'cursor'), /no soportado/);
  assert.throws(() => run('sync', dir), /no está inicializado/);
  assert.ok(!fs.existsSync(dir)); // un error de uso no deja la carpeta creada
});

test('setup instala /os-init global sin tocar uno ajeno', (t) => {
  const dir = tmpDir(t);
  const claude = path.join(dir, 'claude/commands/os-init.md');
  const opencode = path.join(dir, 'xdg/opencode/commands/os-init.md');
  const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'claude'), XDG_CONFIG_HOME: path.join(dir, 'xdg') };
  const setup = () => spawnSync('node', [cli, 'setup'], { encoding: 'utf8', env });
  assert.equal(setup().status, 0);
  assert.equal(setup().stderr, ''); // repetirlo actualiza el fichero propio
  const text = fs.readFileSync(claude, 'utf8');
  assert.match(text, /model: haiku/);
  assert.ok(text.includes(`node "${cli.replaceAll(path.sep, '/')}" init . $ARGUMENTS`));
  assert.doesNotMatch(text, /\{\{sdd\}\}|context: fork/);
  assert.match(fs.readFileSync(opencode, 'utf8'), /model: claude-agent\/haiku/);
  fs.writeFileSync(claude, 'mío');
  assert.match(setup().stderr, /no se sobrescribe/);
  assert.equal(fs.readFileSync(claude, 'utf8'), 'mío');
});

test('no inicia en la carpeta personal', (t) => {
  const dir = tmpDir(t);
  const { status, stderr } = spawnSync('node', [cli, 'init', dir], { encoding: 'utf8', env: { ...process.env, HOME: dir, USERPROFILE: dir } });
  assert.equal(status, 1);
  assert.match(stderr, /carpeta personal/);
  assert.deepEqual(fs.readdirSync(dir), []);
});
