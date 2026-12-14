import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

test('publicação aponta o mapa de imports somente para painel-email', () => {
  // Simular o curl com uma função local e inspecionar as partes do formulário.
  const r = spawnSync('bash', ['-c', `
    curl() {
      printf '%s\\n' "$@" >&2
      echo '{"status":"ACTIVE","version":1}'
    }
    . "$0"
  `, 'scripts/publicar-functions.sh', 'painel-email', 'painel-auth'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8',
    env: { PATH: process.env.PATH, SUPABASE_ACCESS_TOKEN: 'teste', SUPABASE_PROJECT_REF: 'teste' },
  });
  assert.equal(r.status, 0, r.stderr);
  const metadados = [...r.stderr.matchAll(/^metadata=(.+);type=application\/json$/gm)].map(m => JSON.parse(m[1]));
  assert.deepEqual(metadados, [
    { name: 'painel-email', entrypoint_path: 'index.ts', verify_jwt: false, import_map_path: 'deno.json' },
    { name: 'painel-auth', entrypoint_path: 'index.ts', verify_jwt: false },
  ]);
  assert.match(r.stderr, /^file=@painel-email\/deno\.json;filename=deno\.json;type=application\/json$/m);
});
