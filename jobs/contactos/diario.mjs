// Envio diário automático (até MAX_DIA por dia) dos contactos de jobs/contactos/lote-*.json por Brevo.
// Regras aprovadas pelo responsável (2026-12-11): endereços públicos verificados, personalizados, 1 envio por pessoa (histórico do Brevo), parar à 1.ª devolução/queixa.
// Falha fechada: se o Brevo não responder, não envia. Segredo: BREVO_API_KEY (nunca impresso).
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brevo, jaEnviado, payload } from './enviar.mjs';
import { avaliar } from './vigia.mjs';

export const MAX_DIA = 5;
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

/** Quantos emails ainda se podem enviar hoje (função pura). */
export const restantes = (pedidosHoje, max = MAX_DIA) => Math.max(0, max - Number(pedidosHoje ?? 0));

/** Contactos de todos os lotes, por ordem de ficheiro, sem repetir o mesmo endereço (função pura). */
export function fila(lotes) {
  const vistos = new Set();
  const r = [];
  for (const { lote, contactos } of lotes) for (const c of contactos) { const k = c.para.trim().toLowerCase(); if (!vistos.has(k)) { vistos.add(k); r.push({ ...c, lote }); } }
  return r;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const chave = process.env.BREVO_API_KEY;
  if (!chave) { console.error('falta o segredo BREVO_API_KEY'); process.exit(1); }
  const out = (k, v) => process.env.GITHUB_OUTPUT && appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`);
  const lotes = readdirSync(dir).filter((f) => /^lote-.*\.json$/.test(f)).sort().map((f) => JSON.parse(readFileSync(path.join(dir, f), 'utf8')));
  const todos = fila(lotes);
  todos.forEach((c) => payload(c, c.lote)); // valida tudo antes de enviar seja o que for

  const hoje = new Date().toISOString().slice(0, 10);
  const [r30, rhoje] = await Promise.all([
    brevo('GET', '/smtp/statistics/aggregatedReport?days=30', chave),
    brevo('GET', `/smtp/statistics/aggregatedReport?startDate=${hoje}&endDate=${hoje}`, chave),
  ]);
  const v = avaliar(r30);
  if (v.alerta) { console.log(`PAUSADO por segurança: devoluções/queixas nos últimos 30 dias (${v.resumo}). Não enviou nada; a vigia mantém o alerta único.`); out('enviados', 0); out('parado', 'true'); out('resumo', v.resumo); process.exit(0); }

  let vagas = restantes(rhoje.requests);
  const enviados = [];
  for (const c of todos) {
    if (vagas <= 0) break;
    if (await jaEnviado(chave, c.para)) continue;
    const r = await brevo('POST', '/smtp/email', chave, payload(c, c.lote));
    console.log(`enviado: ${c.para} (${r.messageId})`);
    enviados.push({ nome: c.nome, para: c.para });
    vagas--;
    await espera(2000);
  }
  console.log(`concluído: ${enviados.length} enviados hoje, ${todos.length} contactos nos lotes`);
  writeFileSync(path.join(process.env.RUNNER_TEMP ?? '/tmp', 'enviados-hoje.json'), JSON.stringify({ lote: `diário ${hoje}`, contactos: enviados }));
  out('enviados', enviados.length);
}
