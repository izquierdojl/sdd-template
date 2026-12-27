// Requiere "openspec" en el PATH.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const cli = path.resolve(import.meta.dirname, '../bin/sdd.mjs');
const run = (...args) => execFileSync('node', [cli, ...args], { encoding: 'utf8', stdio: 'pipe' });

test('init y sync', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sdd-test-'));
  const file = (p) => path.join(dir, p);
  const text = (p) => fs.readFileSync(file(p), 'utf8');
  fs.writeFileSync(file('opencode.json'), '{"autoupdate": false}');

  run('init', dir);
  assert.match(text('.claude/commands/os-apply.md'), /model: sonnet\ncontext: fork/);
  assert.doesNotMatch(text('.claude/commands/os-propose.md'), /context:/);
  assert.match(text('.opencode/commands/os-verify.md'), /subagent: true/);
  assert.equal(JSON.parse(text('opencode.json')).autoupdate, false);
  assert.equal(JSON.parse(text('.claude/settings.json')).model, 'opus');
  assert.ok(fs.existsSync(file('.claude/skills/openspec-verify-change/SKILL.md')));
  assert.match(text('openspec/config.yaml'), /MariaDB/);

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
  fs.rmSync(dir, { recursive: true, force: true });
});
