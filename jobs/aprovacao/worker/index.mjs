// Cloudflare Worker: recebe os botões e as respostas de texto do Telegram e guarda a decisão por post (KV "APROVACAO").
// Segredos (Worker): TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID (só este chat é aceite), WEBHOOK_SECRET, API_KEY (usada pelos workflows).
import { idCurto, lerAdiamento, formatarLisboa, decidir } from '../src/estado.mjs';

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'content-type': 'application/json' } });
const igual = (a, b) => { // comparação em tempo constante
  a = String(a ?? ''); b = String(b ?? ''); if (!a || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0;
};
const get = async (kv, k) => { const v = await kv.get(k); return v ? JSON.parse(v) : null; };
const put = (kv, k, v) => kv.put(k, JSON.stringify(v), { expirationTtl: 60 * 86400 });

async function tg(env, metodo, corpo) {
  const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${metodo}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(corpo) });
  if (!r.ok) console.error(`telegram ${metodo} HTTP ${r.status}`); // nunca regista o token
  return r.ok;
}
const ESTADOS = { ok: ['ok', '✅ Aprovado'], cancel: ['cancelado', '🚫 Cancelado'] };

/** Dispara um workflow GitHub só quando há trabalho. Sem GH_DISPATCH_TOKEN é um no-op seguro. */
export async function dispararWorkflow(env, workflow, fetchImpl = fetch) {
  if (!env.GH_DISPATCH_TOKEN) return false;
  const repo = env.GITHUB_REPOSITORY ?? 'pulsoaberto/plataforma';
  const r = await fetchImpl(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.GH_DISPATCH_TOKEN}`, accept: 'application/vnd.github+json', 'content-type': 'application/json', 'user-agent': 'PulsoAberto-bot' },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!r.ok) console.error(`github dispatch ${workflow} HTTP ${r.status}`); // nunca regista o token
  return r.ok;
}

async function dispararComCooldown(env, workflow, agora = new Date()) {
  const chave = `dispatch:${workflow}`;
  const ultimo = Number(await env.APROVACAO.get(chave) ?? 0);
  if (agora.getTime() - ultimo < 3600000) return false;
  const ok = await dispararWorkflow(env, workflow);
  if (ok) await env.APROVACAO.put(chave, String(agora.getTime()), { expirationTtl: 86400 });
  return ok;
}

/** Cron do Worker (15 min): substitui polling frequente no GitHub Actions quando o token de dispatch está configurado. */
export async function aoCron(env, agora = new Date()) {
  if (!env.GH_DISPATCH_TOKEN) return { reel: false, comentarios: false };
  let reel = false, comentarios = false;
  for (const k of (await env.APROVACAO.list({ prefix: 'rec:' })).keys) {
    const r = await get(env.APROVACAO, k.name); if (!r) continue;
    if ((r.comentarios ?? []).some((c) => !c.processado)) comentarios = true;
    const ehReel = r.tipo === 'reel' || r.exigir_ok === true;
    if (ehReel && decidir({ ...r, exigir_ok: r.exigir_ok !== false }, agora, 60).acao === 'publicar') reel = true;
  }
  return {
    reel: reel ? await dispararComCooldown(env, 'instagram-reel-publicar.yml', agora) : false,
    comentarios: comentarios ? await dispararComCooldown(env, 'aprovacao-comentarios.yml', agora) : false,
  };
}

export async function aoCallback(env, cq, agora = new Date()) {
  const [acao, id] = String(cq.data ?? '').split(':');
  const chat = cq.message?.chat?.id, msg = cq.message?.message_id;
  const rec = await get(env.APROVACAO, `rec:${id}`);
  const responder = (texto) => tg(env, 'answerCallbackQuery', { callback_query_id: cq.id, text: texto });
  if (!rec) return responder('Este post já não está registado.');
  if (rec.estado === 'publicado') return responder('Já foi publicado.');
  const marcar = (txt) => msg && tg(env, 'editMessageReplyMarkup', { chat_id: chat, message_id: msg, reply_markup: { inline_keyboard: [[{ text: txt, callback_data: `x:${id}` }]] } });
  if (rec.bloqueio && (acao === 'ok' || acao === 'adiar')) return responder('Tem um comentário por resolver: o post fica em espera até ser corrigido e reenviado. Podes cancelar ou comentar de novo.');
  if (ESTADOS[acao]) {
    const [estado, txt] = ESTADOS[acao];
    await put(env.APROVACAO, `rec:${id}`, { ...rec, estado, decidido_em: agora.toISOString() });
    await env.APROVACAO.delete('espera');
    if (estado === 'ok' && (rec.tipo === 'reel' || rec.exigir_ok === true)) await dispararWorkflow(env, 'instagram-reel-publicar.yml');
    await marcar(txt); return responder(txt);
  }
  if (acao === 'adiar' || acao === 'comentar') {
    await put(env.APROVACAO, 'espera', { tipo: acao, id, msg });
    await responder('Escreve a resposta');
    return tg(env, 'sendMessage', { chat_id: chat, text: acao === 'adiar' ? 'Para quando? Escreve a data e a hora (Lisboa), por exemplo: 3/12 21:30, amanhã 19h ou hoje 22:00.' : 'Escreve o comentário (o que deve ser corrigido). O post fica em espera até estar resolvido.' });
  }
  return responder('Ação desconhecida.');
}

export async function aoTexto(env, m, agora = new Date()) {
  const chat = m.chat.id, texto = String(m.text ?? '').trim();
  const resp = (t) => tg(env, 'sendMessage', { chat_id: chat, text: t });
  const espera = await get(env.APROVACAO, 'espera');
  if (!espera) return resp('Usa os botões por baixo da pré-visualização (OK, Cancelar, Adiar, Comentar).');
  const rec = await get(env.APROVACAO, `rec:${espera.id}`);
  if (!rec || rec.estado === 'publicado') { await env.APROVACAO.delete('espera'); return resp('Esse post já não pode ser alterado.'); }
  if (espera.tipo === 'adiar' && rec.bloqueio) { await env.APROVACAO.delete('espera'); return resp('Tem um comentário por resolver: o post fica em espera até ser corrigido e reenviado.'); }
  if (espera.tipo === 'adiar') {
    const r = lerAdiamento(texto, agora);
    if (!r.ok) return resp(`${r.erro} Tenta outra vez.`);
    await put(env.APROVACAO, `rec:${espera.id}`, { ...rec, estado: 'adiado', adiado_para: r.data.toISOString(), decidido_em: agora.toISOString() });
    await env.APROVACAO.delete('espera');
    return resp(`⏰ Adiado para ${formatarLisboa(r.data)} (hora de Lisboa).`);
  }
  if (!texto) return resp('Comentário vazio. Escreve outra vez.');
  const coms = [...(rec.comentarios ?? []), { texto: texto.slice(0, 2000), em: agora.toISOString(), processado: false }];
  await put(env.APROVACAO, `rec:${espera.id}`, { ...rec, estado: 'comentado', bloqueio: true, comentarios: coms, decidido_em: agora.toISOString() });
  await env.APROVACAO.delete('espera');
  await dispararWorkflow(env, 'aprovacao-comentarios.yml');
  return resp('💬 Comentário guardado. O post fica em espera até a correção estar resolvida; envio nova pré-visualização depois.');
}

async function api(env, req, url) {
  if (!igual((req.headers.get('authorization') ?? '').replace(/^Bearer /, ''), env.API_KEY)) return json({ erro: 'não autorizado' }, 401);
  const corpo = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  const slug = corpo.slug ?? url.searchParams.get('slug');
  const id = slug ? idCurto(slug) : null;
  if (url.pathname === '/api/registar' && req.method === 'POST') { // idempotente: não repõe um post já decidido
    if (!slug || !corpo.hora_prevista) return json({ erro: 'slug e hora_prevista obrigatórios' }, 400);
    const ex = await get(env.APROVACAO, `rec:${id}`);
    if (ex) return json({ existe: true, id, estado: ex.estado });
    await put(env.APROVACAO, `rec:${id}`, { slug, id, estado: 'pendente', hora_prevista: corpo.hora_prevista, tipo: corpo.tipo === 'reel' ? 'reel' : 'post', exigir_ok: corpo.exigir_ok === true, criado_em: new Date().toISOString(), comentarios: [] });
    return json({ existe: false, id });
  }
  if (url.pathname === '/api/reabrir' && req.method === 'POST') { // depois de resolver um comentário: volta a pendente para nova prévia
    const ex = id && await get(env.APROVACAO, `rec:${id}`); if (!ex) return json({ erro: 'não existe' }, 404);
    await put(env.APROVACAO, `rec:${id}`, { ...ex, estado: 'pendente', bloqueio: false, hora_prevista: corpo.hora_prevista ?? ex.hora_prevista, adiado_para: undefined });
    return json({ id, estado: 'pendente' });
  }
  if (url.pathname === '/api/chat' && req.method === 'GET') return json({ chat: String(env.TELEGRAM_CHAT_ID) });
  if (url.pathname === '/api/estado' && req.method === 'GET') { const ex = id && await get(env.APROVACAO, `rec:${id}`); return ex ? json(ex) : json({ erro: 'não existe' }, 404); }
  if (url.pathname === '/api/publicado' && req.method === 'POST') { const ex = id && await get(env.APROVACAO, `rec:${id}`); if (!ex) return json({ erro: 'não existe' }, 404); await put(env.APROVACAO, `rec:${id}`, { ...ex, estado: 'publicado' }); return json({ id, estado: 'publicado' }); }
  if (url.pathname === '/api/comentarios' && req.method === 'GET') {
    const out = []; for (const k of (await env.APROVACAO.list({ prefix: 'rec:' })).keys) { const r = await get(env.APROVACAO, k.name); (r?.comentarios ?? []).forEach((c, n) => { if (!c.processado) out.push({ id: r.id, slug: r.slug, n, texto: c.texto, em: c.em, hora_prevista: r.hora_prevista }); }); }
    return json(out);
  }
  if (url.pathname === '/api/comentarios/ack' && req.method === 'POST') {
    const ex = corpo.id && await get(env.APROVACAO, `rec:${corpo.id}`); if (!ex?.comentarios?.[corpo.n]) return json({ erro: 'não existe' }, 404);
    ex.comentarios[corpo.n].processado = true; await put(env.APROVACAO, `rec:${ex.id}`, ex); return json({ ok: true });
  }
  return json({ erro: 'rota desconhecida' }, 404);
}

export default {
  async scheduled(_event, env) { await aoCron(env); },
  async fetch(req, env) {
    const url = new URL(req.url);
    try {
      if (url.pathname === '/telegram' && req.method === 'POST') {
        if (!igual(req.headers.get('x-telegram-bot-api-secret-token'), env.WEBHOOK_SECRET)) return new Response('forbidden', { status: 403 });
        const u = await req.json();
        const chat = u.callback_query?.message?.chat?.id ?? u.message?.chat?.id;
        if (String(chat) !== String(env.TELEGRAM_CHAT_ID)) return new Response('ok'); // ignora outros chats em silêncio
        if (u.callback_query) await aoCallback(env, u.callback_query); else if (u.message?.text) await aoTexto(env, u.message);
        return new Response('ok');
      }
      if (url.pathname.startsWith('/api/')) return await api(env, req, url);
      return new Response('Pulso Aberto · aprovação', { status: 404 });
    } catch (e) { console.error('erro', e.message); return json({ erro: 'interno' }, 500); }
  },
};
