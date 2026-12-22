import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descarregarJson } from '../src/download.js';

const resp = (corpo, headers = {}) => new Response(corpo, { status: 200, headers });
const semEspera = { esperaMs: 0, dormir: async () => {} };

test('truncado rejeitado, retry com completo sucede', async () => {
  let n = 0;
  const fetchFn = async () => (++n === 1 ? resp('[{"IniLeg":"XVII"') : resp('[{"IniLeg":"XVII"}]'));
  const { dados, bytes } = await descarregarJson('https://x', { fetchFn, ...semEspera });
  assert.equal(n, 2); assert.equal(dados.length, 1); assert.ok(bytes > 0);
});

test('HTML rejeitado e esgota tentativas', async () => {
  const fetchFn = async () => resp('<html>erro</html>');
  await assert.rejects(descarregarJson('https://x', { fetchFn, tentativas: 2, ...semEspera }), /HTML/);
});

test('content-length divergente sem gzip = truncado', async () => {
  const fetchFn = async () => resp('[1]', { 'content-length': '999' });
  await assert.rejects(descarregarJson('https://x', { fetchFn, tentativas: 1, ...semEspera }), /truncado/);
});
