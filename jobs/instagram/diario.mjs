// Ronda diária do Instagram: decide, gera o pacote e escreve as saídas para o workflow. Não publica (isso é do workflow).
// Uso: node jobs/instagram/diario.mjs --dados <pasta com iniciativas.json e meta.json> [--hoje AAAA-MM-DD] [--saida assets/posts]
import { readFileSync, readdirSync, existsSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { planear, dataLisboa, agendadoJaPublicado, postsDeAgendadosHoje } from './src/selecao.mjs';
import { carrosselLei, carrosselResumo, carrosselMensal, carrosselVaiAVotos, escrever } from './src/cartoes.mjs';
import { buscarAgenda, diasComVotacoes, iniciativasDaSemana, proximoVaiAVotos } from './src/agenda.mjs';
import { estatisticasDeSite, decididasDoMes, N_MIN_BLOCO } from './src/mensal.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const AQUI = path.dirname(fileURLToPath(import.meta.url));
const horaLisboa = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', hour12: false }).format(new Date());
const hora = arg('hora', Number(horaLisboa) < 17 ? '14' : '19');
const dadosDir = arg('dados'); const saida = arg('saida', 'assets/posts'); const hoje = arg('hoje', dataLisboa(new Date()));
if (!dadosDir) { console.error('falta --dados'); process.exit(2); }
const config = JSON.parse(readFileSync(path.join(AQUI, 'auto.json'), 'utf8'));
const itens = JSON.parse(readFileSync(path.join(dadosDir, 'iniciativas.json'), 'utf8'));
const meta = JSON.parse(readFileSync(path.join(dadosDir, 'meta.json'), 'utf8'));
const saidaGH = (k, v) => { console.log(`${k}=${v}`); if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${k}=${v}\n`); };

// Estado real da conta (idempotência e limites). Em ensaio sem token, assume-se vazio e avisa-se.
async function postsIG() {
  const { IG_TOKEN: t, IG_USER: u } = process.env;
  if (!t || !u) { console.warn('AVISO: sem IG_TOKEN/IG_USER; limites e duplicados não verificados na conta'); return []; }
  // Até 3 tentativas com espera crescente para erros transitórios (429/5xx/rede); 4xx devolve o erro da Meta (sem token) para diagnóstico.
  const url = `https://graph.facebook.com/v21.0/${u}/media?fields=timestamp,caption&limit=50&access_token=${encodeURIComponent(t)}`;
  let ultimo;
  for (let k = 1; k <= 3; k++) {
    try {
      const r = await fetch(url);
      if (r.ok) return (await r.json()).data ?? [];
      const corpo = (await r.text()).replace(t, '***').slice(0, 500);
      ultimo = new Error(`Instagram media HTTP ${r.status}: ${corpo}`);
      if (r.status < 500 && r.status !== 429) throw ultimo;
    } catch (e) { ultimo = e; if (/HTTP 4(?!29)/.test(e.message)) throw e; }
    console.warn(`media: tentativa ${k} falhou (${ultimo.message}); a repetir`);
    await new Promise((res) => setTimeout(res, 2000 * k * k));
  }
  throw ultimo;
}
const publicadosIds = new Set();
if (existsSync(saida)) for (const d of readdirSync(saida)) { const f = path.join(saida, d, 'meta.json'); if (existsSync(f)) { const m = JSON.parse(readFileSync(f, 'utf8')); if (m.ini_id) publicadosIds.add(String(m.ini_id)); } }

const posts = await postsIG();
// Tema por série (decisão de 2026-11-29): leis claro; resumo, destaque e explicações escuro. Definido em cartoes.mjs.
// Pacotes agendados (ex.: anúncio de uma secção nova): saem quando a página existir e o pacote estiver verificado, uma só vez.
const SITE = process.env.SITE || 'https://pulsoaberto.pt';
const agendados = existsSync(path.join(AQUI, 'agendados.json')) ? JSON.parse(readFileSync(path.join(AQUI, 'agendados.json'), 'utf8')) : [];
const primeiraLinha = (a) => readFileSync(path.join(a.pacote, 'legenda.txt'), 'utf8').split('\n')[0].trim();
async function agendadoPronto() {
  const limite = config.max_por_dia + (hoje.endsWith('-01') ? 1 : 0); // dia 1: lei/resumo às 14h + mensal às 19h
  if (posts.filter((p) => dataLisboa(new Date(p.timestamp)) === hoje).length >= limite) { console.log('agendado: limite diário atingido'); return null; }
  for (const a of agendados) {
    if (a.nao_antes_de && hoje < a.nao_antes_de) { console.log(`agendado ${a.pacote}: só a partir de ${a.nao_antes_de}`); continue; }
    if (!a.verificado) { console.log(`agendado ${a.pacote}: aguarda verificação`); continue; }
    if ((a.hora ?? '19') !== String(hora)) { console.log(`agendado ${a.pacote}: é para as ${a.hora ?? '19'}h (ronda das ${hora}h)`); continue; }
    if (agendadoJaPublicado(a, posts, primeiraLinha(a))) continue;
    try { const r = await fetch(SITE + a.requer, { method: 'GET' }); if (r.status === 200) return a; console.log(`agendado ${a.pacote}: ${a.requer} -> ${r.status}`); } catch (e) { console.log(`agendado: erro a verificar ${a.requer}: ${e.message}`); }
  }
  return null;
}
// Agenda da AR: votações marcadas para os próximos dias. Falha da agenda não pára a ronda (avisa e segue sem "vai a votos").
let vaiAVotos = null;
if (config.vai_a_votos && !config.modo_eleitoral) {
  try {
    const fim = new Date(Date.parse(hoje + 'T00:00:00Z') + 6 * 864e5).toISOString().slice(0, 10);
    const ini = new Date(Date.parse(hoje + 'T00:00:00Z') - 7 * 864e5).toISOString().slice(0, 10);
    const eventos = await buscarAgenda(ini, fim);
    const porId = new Map(itens.map((i) => [String(i.id), i]));
    const votacoes = diasComVotacoes(eventos).filter((d) => d > hoje).map((d) => iniciativasDaSemana(eventos, d, porId));
    vaiAVotos = proximoVaiAVotos({ hoje, votacoes, postsIG: posts });
    console.log(`agenda: ${votacoes.length} dia(s) com votações; ${vaiAVotos ? `vai a votos de ${vaiAVotos.dia}` : 'nada a anunciar hoje'}`);
  } catch (e) { console.log(`::warning::Agenda da AR indisponível; sem "vai a votos" nesta ronda: ${e.message}`); }
}
// Tema alternado: o contrário do último pacote publicado (meta.tema do mais recente por data).
function temaAlternado() {
  if (!existsSync(saida)) return 'claro';
  const pacotes = readdirSync(saida).filter((d) => /^\d{4}-\d{2}-\d{2}/.test(d) && existsSync(path.join(saida, d, 'meta.json'))).sort();
  for (const d of pacotes.reverse()) { const t = JSON.parse(readFileSync(path.join(saida, d, 'meta.json'), 'utf8')).tema; if (t) return t === 'claro' ? 'escuro' : 'claro'; }
  return 'claro';
}
const mesForcado = arg('mes'); // só para ensaio: gera o resumo mensal desse mês (AAAA-MM) com os dados atuais
// Posts agendados já publicados hoje (ex.: destaque às 14h) não contam para o limite diário das publicações normais (resumo semanal às 19h).
const nAgendadosHoje = postsDeAgendadosHoje(agendados.filter((a) => a.verificado).map((a) => ({ ...a, primeira: primeiraLinha(a) })), posts, hoje);
const configPlano = { ...config, max_por_dia: config.max_por_dia + nAgendadosHoje };
let plano = mesForcado ? { acao: 'mensal', per: { ano: Number(mesForcado.slice(0, 4)), mes: Number(mesForcado.slice(5)) }, motivo: `ensaio forçado do resumo mensal ${mesForcado}` } : planear({ itens, hoje, postsIG: posts, publicadosIds, config: configPlano, hora, consultadoEm: (meta.consultado_em ?? '').slice(0, 10), vaiAVotos });
let estMensal = null;
if (plano.acao === 'mensal') { // números do mês vêm do JSON publicado pelo site (mesmo cálculo das páginas)
  const chave = `${plano.per.ano}-${String(plano.per.mes).padStart(2, '0')}`;
  const r = await fetch(`${SITE}/dados/estatisticas/mensal/${chave}.json`);
  if (!r.ok) plano = { acao: 'nada', motivo: `mensal ${chave}: JSON do site HTTP ${r.status}; adiado` };
  else {
    estMensal = estatisticasDeSite(await r.json(), plano.per);
    estMensal.lista = decididasDoMes(itens, plano.per, estMensal.dadosAte);
    if (estMensal.mesIncompleto || (estMensal.votacoes < N_MIN_BLOCO && !estMensal.entradas.total)) plano = { acao: 'nada', motivo: `mensal ${chave}: não publica (mes_incompleto=${estMensal.mesIncompleto}, votações=${estMensal.votacoes}, entradas=${estMensal.entradas.total}); volta a tentar nos dias seguintes (até dia 4)` };
    else if (estMensal.votacoes < N_MIN_BLOCO) console.log(`mensal ${chave}: poucas votações (${estMensal.votacoes} < ${N_MIN_BLOCO}); versão reduzida (decisões e entradas)`);
  }
}
// Pacotes agendados só correm se não houver resumo mensal a publicar (se o mensal foi recusado, o agendado pode sair).
const ag = config.modo_eleitoral || plano.acao === 'mensal' ? null : await agendadoPronto();
if (ag) {
  console.log(`PLANO ${hoje}: agendado — ${ag.pacote}`);
  saidaGH('acao', 'agendado'); saidaGH('motivo', `pacote agendado ${ag.pacote}`); saidaGH('pacote', ag.pacote);
  process.exit(0);
}
console.log(`PLANO ${hoje}: ${plano.acao} — ${plano.motivo}`);
saidaGH('acao', plano.acao); saidaGH('motivo', plano.motivo.replace(/\n/g, ' '));
if (plano.acao === 'nada') { saidaGH('pacote', ''); process.exit(0); }
const ctx = { consultadoEm: meta.consultado_em };
const pacote = plano.acao === 'vaivotos' ? carrosselVaiAVotos(plano.dados, { ...ctx, tema: temaAlternado() }) : plano.acao === 'individual' ? carrosselLei(plano.item, ctx) : plano.acao === 'mensal' ? carrosselMensal(estMensal, ctx) : carrosselResumo(plano.semana, ctx);
pacote.meta.publicado_em = hoje; // data de publicação (≠ data da votação na pasta): idade para Reel conta daqui
const pasta = path.join(saida, pacote.slug);
await escrever(pacote, pasta);
console.log('Pacote:', pasta);
saidaGH('pacote', pasta);
