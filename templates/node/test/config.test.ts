import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadDbConfig } from '../src/config.ts';

const env = { DB_USER: 'app', DB_PASSWORD: 'x', DB_NAME: 'app' };

test('aplica los valores por defecto', () => {
  const config = loadDbConfig(env);
  assert.equal(config.host, 'localhost');
  assert.equal(config.port, 3306);
});

test('falla si falta una variable obligatoria', () => {
  assert.throws(() => loadDbConfig({ ...env, DB_NAME: '' }), /DB_NAME/);
});

test('rechaza un puerto no válido', () => {
  assert.throws(() => loadDbConfig({ ...env, DB_PORT: 'abc' }), /DB_PORT/);
});
