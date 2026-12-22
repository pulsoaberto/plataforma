import { test } from 'node:test';
import assert from 'node:assert/strict';
import { descobrirUrl, FICHEIROS_DIRETOS } from '../src/descobrir.js';

const res = (status, body='') => ({ ok: status>=200 && status<300, status, text: async () => body, headers: { get: () => 'text/html' } });

test('403 na pagina inicial usa ficheiro direto oficial', async () => {
  const url = await descobrirUrl('XVII', async () => res(403));
  assert.equal(url, FICHEIROS_DIRETOS.XVII);
  assert.match(url, /^https:\/\/app\.parlamento\.pt\/webutils\/docs\/doc\.txt\?.*fich=IniciativasXVII_json/);
});

test('legislatura sem ficheiro direto continua a falhar', async () => {
  await assert.rejects(() => descobrirUrl('XVI', async () => res(403)), /pagina inicial HTTP 403/);
});
