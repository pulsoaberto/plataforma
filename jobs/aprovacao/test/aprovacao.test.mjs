import test from 'node:test';
import assert from 'node:assert/strict';
import { idCurto, lerAdiamento, lisboaParaUTC, decidir, horaPrevista } from '../src/estado.mjs';
import worker, { aoCallback, aoTexto, aoCron, dispararWorkflow } from '../worker/index.mjs';

const U = (s) => new Date(s);

test('lisboaParaUTC: inverno (UTC+0) e verão (UTC+1); hora inexistente na mudança', () => {
  assert.equal(lisboaParaUTC(2026, 12, 3, 21, 30).toISOString(), '2026-12-03T21:30:00.000Z');
  assert.equal(lisboaParaUTC(2027, 7, 3, 21, 30).toISOString(), '2027-07-03T20:30:00.000Z');
  assert.equal(lisboaParaUTC(2027, 3, 28, 1, 30), null); // 01:00 -> 02:00 nesse dia
});
test('horaPrevista usa o dia de Lisboa', () => {
  assert.equal(horaPrevista(19, U('2026-12-01T11:00:00Z')).toISOString(), '2026-12-01T19:00:00.000Z');
  assert.equal(horaPrevista(19, U('2027-07-01T22:30:00Z')).toISOString(), '2027-07-01T18:00:00.000Z'); // 23:30 Lisboa: ainda dia 1
});
test('lerAdiamento: formatos aceites', () => {
  const ag = U('2026-12-01T11:00:00Z');
  assert.equal(lerAdiamento('3/12 21:30', ag).data.toISOString(), '2026-12-03T21:30:00.000Z');
  assert.equal(lerAdiamento('03/12/2026 21h', ag).data.toISOString(), '2026-12-03T21:00:00.000Z');
  assert.equal(lerAdiamento('2026-12-03 9:05', ag).data.toISOString(), '2026-12-03T09:05:00.000Z');
  assert.equal(lerAdiamento('hoje 22:00', ag).data.toISOString(), '2026-12-01T22:00:00.000Z');
  assert.equal(lerAdiamento('Amanhã 19h', ag).data.toISOString(), '2026-12-02T19:00:00.000Z');
  assert.equal(lerAdiamento('1/1 10:00', ag).data.toISOString(), '2027-01-01T10:00:00.000Z'); // sem ano e já passou
});
test('lerAdiamento: rejeita lixo, passado, inexistente e >60 dias', () => {
  const ag = U('2026-12-01T11:00:00Z');
  for (const t of ['', 'logo', '3/12', '31/2 10:00', '3/12 25:00', 'hoje 11:02', 'hoje 08:00', '1/6/2027 10:00']) assert.equal(lerAdiamento(t, ag).ok, false, t);
});
test('decidir: regras de publicação', () => {
  const prev = '2026-12-01T19:00:00.000Z', R = (o) => ({ hora_prevista: prev, ...o });
  assert.equal(decidir(null, U('2026-12-01T19:00:00Z')).acao, 'publicar');
  assert.equal(decidir(null, U('2026-12-01T19:00:00Z')).aviso, true);
  assert.equal(decidir(R({ estado: 'ok' }), U('2026-12-01T19:00:00Z')).acao, 'publicar');
  assert.equal(decidir(R({ estado: 'cancelado' }), U('2026-12-02T19:00:00Z')).acao, 'cancelar');
  assert.equal(decidir(R({ estado: 'comentado' }), U('2026-12-01T23:00:00Z')).acao, 'esperar'); // sem tolerância
  assert.equal(decidir(R({ estado: 'pendente' }), U('2026-12-01T19:59:00Z')).acao, 'esperar');
  assert.equal(decidir(R({ estado: 'pendente' }), U('2026-12-01T20:00:00Z')).acao, 'publicar');
  assert.equal(decidir(R({ estado: 'adiado', adiado_para: '2026-12-03T21:30:00.000Z' }), U('2026-12-01T20:30:00Z')).acao, 'esperar');
  assert.equal(decidir(R({ estado: 'adiado', adiado_para: '2026-12-03T21:30:00.000Z' }), U('2026-12-03T21:30:00Z')).acao, 'publicar');
  // regressão 2026-12-02: comentário seguido de Adiar não pode deixar publicar
  assert.equal(decidir(R({ estado: 'adiado', bloqueio: true, adiado_para: '2026-12-02T22:00:00.000Z' }), U('2026-12-02T22:30:00Z')).acao, 'esperar');
  assert.equal(decidir(R({ estado: 'ok', bloqueio: true }), U('2026-12-02T22:30:00Z')).acao, 'esperar');
  assert.equal(decidir(R({ estado: 'cancelado', bloqueio: true }), U('2026-12-02T22:30:00Z')).acao, 'cancelar');
  assert.equal(decidir(R({ estado: 'inventado' }), U('2026-12-01T20:30:00Z')).acao, 'esperar');
});
test('idCurto é estável e cabe em callback_data', () => {
  assert.equal(idCurto('2026-12-01-x'), idCurto('2026-12-01-x'));
  assert.ok(`adiar:${idCurto('a'.repeat(300))}`.length <= 64);
});

// --- Worker com KV e Telegram simulados ---
const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })) }) }; };
const amb = () => ({ APROVACAO: kv(), TELEGRAM_BOT_TOKEN: 'TOKEN', TELEGRAM_CHAT_ID: '42', WEBHOOK_SECRET: 'seg', API_KEY: 'chave' });
const chamadas = []; globalThis.fetch = async (u, o) => { chamadas.push({ u: String(u), corpo: o?.body ? JSON.parse(o.body) : null }); return new Response('{"ok":true}', { status: 200 }); };
const api = (env, m, p, corpo, chave = 'chave') => worker.fetch(new Request('https://w.test' + p, { method: m, headers: { authorization: `Bearer ${chave}` }, body: corpo ? JSON.stringify(corpo) : undefined }), env);

test('API: autenticação, registo idempotente e estado', async () => {
  const env = amb(), slug = '2026-12-01-teste', id = idCurto(slug);
  assert.equal((await api(env, 'GET', '/api/estado?slug=x', null, 'errada')).status, 401);
  assert.equal((await (await api(env, 'POST', '/api/registar', { slug, hora_prevista: '2026-12-01T19:00:00.000Z' })).json()).existe, false);
  await aoCallback(env, { id: 'c', data: `cancel:${id}`, message: { chat: { id: 42 }, message_id: 7 } });
  const r2 = await (await api(env, 'POST', '/api/registar', { slug, hora_prevista: '2026-12-01T19:00:00.000Z' })).json();
  assert.deepEqual([r2.existe, r2.estado], [true, 'cancelado']); // não repõe um post já decidido
  assert.equal((await (await api(env, 'GET', `/api/estado?slug=${slug}`)).json()).estado, 'cancelado');
  assert.equal((await api(env, 'GET', '/api/estado?slug=nao-existe')).status, 404);
});
test('Telegram: OK, adiar com texto livre e comentar (fica em espera)', async () => {
  const env = amb(), slug = '2026-12-01-b', id = idCurto(slug);
  await api(env, 'POST', '/api/registar', { slug, hora_prevista: '2026-12-01T19:00:00.000Z' });
  const cb = (acao) => aoCallback(env, { id: 'c', data: `${acao}:${id}`, message: { chat: { id: 42 }, message_id: 7 } });
  const est = async () => (await (await api(env, 'GET', `/api/estado?slug=${slug}`)).json());
  await cb('ok'); assert.equal((await est()).estado, 'ok');
  await cb('adiar'); await aoTexto(env, { chat: { id: 42 }, text: 'logo' }); assert.equal((await est()).estado, 'ok'); // texto inválido não muda nada
  await aoTexto(env, { chat: { id: 42 }, text: '3/12 21:30' }, U('2026-12-01T11:00:00Z'));
  assert.deepEqual([(await est()).estado, (await est()).adiado_para], ['adiado', '2026-12-03T21:30:00.000Z']);
  await cb('comentar'); await aoTexto(env, { chat: { id: 42 }, text: 'o tema devia ser claro' });
  assert.equal((await est()).estado, 'comentado');
  const pend = await (await api(env, 'GET', '/api/comentarios')).json();
  assert.equal(pend.length, 1); assert.equal(pend[0].texto, 'o tema devia ser claro');
  await api(env, 'POST', '/api/comentarios/ack', { id, n: 0 });
  assert.equal((await (await api(env, 'GET', '/api/comentarios')).json()).length, 0);
  await api(env, 'POST', '/api/reabrir', { slug });
  assert.equal((await est()).estado, 'pendente');
  await api(env, 'POST', '/api/publicado', { slug });
  await cb('cancel'); assert.equal((await est()).estado, 'publicado'); // já publicado: botões deixam de ter efeito
});
test('Webhook: segredo errado e chat estranho são recusados/ignorados', async () => {
  const env = amb(); chamadas.length = 0;
  const post = (seg, chat) => worker.fetch(new Request('https://w.test/telegram', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': seg }, body: JSON.stringify({ message: { chat: { id: chat }, text: 'oi' } }) }), env);
  assert.equal((await post('errado', 42)).status, 403);
  assert.equal((await post('seg', 999)).status, 200);
  assert.equal(chamadas.length, 0); // nada enviado a chats não autorizados
  assert.equal((await post('seg', 42)).status, 200);
  assert.ok(chamadas.length > 0 && chamadas.every((c) => !JSON.stringify(c).includes('"TOKEN"')));
});

test('Comentário é sticky: OK e Adiar depois do comentário não levantam o bloqueio; reabrir sim', async () => {
  const env = amb(), slug = '2026-12-02-sticky', id = idCurto(slug);
  await api(env, 'POST', '/api/registar', { slug, hora_prevista: '2026-12-02T19:00:00.000Z' });
  const cb = (acao) => aoCallback(env, { id: 'c', data: `${acao}:${id}`, message: { chat: { id: 42 }, message_id: 7 } });
  const est = async () => (await (await api(env, 'GET', `/api/estado?slug=${slug}`)).json());
  await cb('comentar'); await aoTexto(env, { chat: { id: 42 }, text: 'moldura a cobrir o rodapé' });
  await cb('ok'); assert.equal((await est()).estado, 'comentado');
  await cb('adiar'); await aoTexto(env, { chat: { id: 42 }, text: 'hoje 22:00' }, U('2026-12-02T20:00:00Z'));
  const e = await est(); assert.equal(e.estado, 'comentado'); assert.equal(e.bloqueio, true);
  assert.equal(decidir(e, U('2026-12-02T23:00:00Z')).acao, 'esperar');
  await api(env, 'POST', '/api/reabrir', { slug });
  const r = await est(); assert.deepEqual([r.estado, r.bloqueio], ['pendente', false]);
  await cb('cancel'); assert.equal((await est()).estado, 'cancelado'); // cancelar vale sempre
});

test('Reels (exigir_ok): pendente nunca publica por tolerância; ok publica; cancelado não', () => {
  const base = { estado: 'pendente', hora_prevista: '2026-12-06T10:00:00Z', exigir_ok: true };
  assert.equal(decidir(base, U('2026-12-09T10:00:00Z'), 60).acao, 'esperar');
  assert.equal(decidir({ ...base, estado: 'ok' }, U('2026-12-06T10:01:00Z'), 60).acao, 'publicar');
  assert.equal(decidir({ ...base, estado: 'cancelado' }, U('2026-12-06T10:01:00Z'), 60).acao, 'cancelar');
  assert.equal(decidir({ ...base, bloqueio: true, estado: 'ok' }, U('2026-12-06T10:01:00Z'), 60).acao, 'esperar');
  assert.equal(decidir({ estado: 'pendente', hora_prevista: '2026-12-06T10:00:00Z' }, U('2026-12-06T11:01:00Z'), 60).acao, 'publicar'); // posts: comportamento inalterado
});

test('Reels derivados de posts já aprovados (exigir_ok=false): publicam após antecedência+tolerância, salvo cancelar/comentário', () => {
  const base = { estado: 'pendente', hora_prevista: '2026-12-11T20:00:00Z', exigir_ok: false }; // hora_prevista = criação + 2 h
  assert.equal(decidir(base, U('2026-12-11T20:30:00Z'), 60).acao, 'esperar');
  assert.equal(decidir(base, U('2026-12-11T21:01:00Z'), 60).acao, 'publicar');
  assert.equal(decidir({ ...base, estado: 'cancelado' }, U('2026-12-11T21:01:00Z'), 60).acao, 'cancelar');
  assert.equal(decidir({ ...base, bloqueio: true }, U('2026-12-11T21:01:00Z'), 60).acao, 'esperar');
  assert.equal(decidir({ ...base, estado: 'publicado' }, U('2026-12-11T21:01:00Z'), 60).acao, 'esperar'); // não republica
});

test('Dispatch GitHub: sem token é no-op; com token chama só o workflow pedido', async () => {
  assert.equal(await dispararWorkflow({}, 'instagram-reel-publicar.yml', async () => { throw new Error('não devia chamar'); }), false);
  let pedido;
  const ok = await dispararWorkflow({ GH_DISPATCH_TOKEN: 'segredo' }, 'aprovacao-comentarios.yml', async (u, o) => { pedido = { u, o }; return new Response(null, { status: 204 }); });
  assert.equal(ok, true);
  assert.match(pedido.u, /aprovacao-comentarios\.yml\/dispatches$/);
  assert.equal(JSON.parse(pedido.o.body).ref, 'main');
});
test('Cron do Worker: dispara Reel aprovado e comentários por processar, com cooldown', async () => {
  const env = { ...amb(), GH_DISPATCH_TOKEN: 'segredo' };
  await api(env, 'POST', '/api/registar', { slug: 'reel-x', tipo: 'reel', hora_prevista: '2026-12-13T10:00:00.000Z', exigir_ok: true });
  await aoCallback(env, { id: 'c', data: `ok:${idCurto('reel-x')}`, message: { chat: { id: 42 }, message_id: 7 } });
  chamadas.length = 0;
  const r1 = await aoCron(env, U('2026-12-13T12:00:00Z'));
  assert.equal(r1.reel, true);
  const r2 = await aoCron(env, U('2026-12-13T12:15:00Z'));
  assert.equal(r2.reel, false); // cooldown de 1 h
});
