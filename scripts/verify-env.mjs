import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..');
const env = resolve(root, '.env');
if (!existsSync(env)) throw new Error('Falta .env en la raíz. Copiar .env.example y configurar credenciales locales.');
const text = readFileSync(env, 'utf8');
const keys = new Set([...text.matchAll(/^\s*([A-Z_][A-Z0-9_]*)\s*=/gm)].map(m => m[1]));
for (const key of ['DB_HOST', 'DB_PORT', 'DB_USERNAME', 'DB_PASSWORD', 'DB_DATABASE']) {
  if (!keys.has(key)) throw new Error(`Falta la variable ${key}`);
}
console.log(JSON.stringify({ ok: true, node: process.version, envKeysPresent: true,
  envSha256: createHash('sha256').update(readFileSync(env)).digest('hex') }, null, 2));
