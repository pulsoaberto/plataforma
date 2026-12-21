// A1 (Fase A): descarrega, normaliza e escreve os dados estáticos do site. Sem base de dados.
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { LEGISLATURA_MVP, ordenarPartidos } from '@pulso/shared';
import { descobrirUrl, UA } from './src/descobrir.js';
import { carregarOpenAR } from './src/openar.js';
import { normalizarIniciativa, PARTIDOS_CONHECIDOS } from './src/normalize.js';
import { validarAntesDePublicar } from './src/validar.js';
import { paraSite, paraIndice, URL_OFICIAL } from './src/export.js';
import { calcularEstatisticas, calcularMensal } from './src/estatisticas/index.js';
import { readFileSync, existsSync } from 'node:fs';

const SAIDA = process.argv[2] ?? 'apps/web/src/data';
const leg = LEGISLATURA_MVP;
// Download com repetições: o servidor da AR devolve por vezes uma página HTML em vez do JSON.
let buf, todos, fonteReserva = null; // dadosAte (AAAA-MM-DD) quando a fonte é a openAR
for (let tentativa = 1; tentativa <= 4; tentativa++) {
  try {
    const url = await descobrirUrl(leg);
    const res = await fetch(url, { headers: { 'user-agent': UA } });
    if (!res.ok) throw new Error(`download HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
    const txt = buf.toString('utf8');
    if (txt.trimStart().startsWith('<')) throw new Error(`a AR devolveu HTML em vez de JSON (${url.replace(/^https?:\/\/[^/]+/, '').slice(0, 120)}; HTTP ${res.status}, ${res.headers.get('content-type') ?? '?'}, ${txt.length} bytes: ${txt.replace(/\s+/g, ' ').slice(0, 200)})`);
    todos = JSON.parse(txt).filter((i) => i.IniLeg === leg);
    break;
  } catch (e) {
    console.error(`tentativa ${tentativa}/4 falhou: ${e.message}`);
    if (tentativa === 4) {
      // AR inacessível (ex.: 403 ao runner): fonte de reserva openAR, com
      // guarda de frescura — recusa dados congelados para não regredir.
      console.error(`AR inacessível (${e.message}); a tentar fonte de reserva openAR`);
      const reserva = await carregarOpenAR(leg);
      todos = reserva.iniciativas;
      buf = Buffer.from(JSON.stringify(todos));
      fonteReserva = reserva.dadosAte;
      console.error(`openAR: ${todos.length} iniciativas, dados até ${fonteReserva}`);
      break;
    }
    await new Promise((r) => setTimeout(r, 45000 * tentativa));
  }
}

const descarregadoEm = new Date().toISOString(); // instante em que o ficheiro da AR foi descarregado com sucesso

const gps = new Set(PARTIDOS_CONHECIDOS);
for (const i of todos) for (const g of i.IniAutorGruposParlamentares ?? []) if (g.GP) gps.add(g.GP);
const ctx = { partidos: gps, representados: [...gps], publicarTipo: () => 1 };
const normalizados = todos.map((raw) => ({ raw, n: normalizarIniciativa(raw, ctx) }));
const itens = normalizados.map(({ raw, n }) => paraSite(raw, n));
// Resumo oficial extrativo (cache gerado por resumos.mjs; nunca texto gerado por IA)
const resumosPath = new URL('./data/resumos.json', import.meta.url);
const resumos = existsSync(resumosPath) ? JSON.parse(readFileSync(resumosPath, 'utf8')) : {};
for (const it of itens) { const r = resumos[it.id]; it.resumo = r?.texto ? { tipo: r.tipo, texto: r.texto, truncado: !!r.truncado } : null; }
console.log(`resumos oficiais: ${itens.filter((i) => i.resumo).length}/${itens.length}`);

const maxDataFase = itens.map((i) => i.data_ultima_fase).filter(Boolean).sort().pop() ?? null;
const semChave = todos.filter((i) => !i.IniId || !Array.isArray(i.IniEventos)).length;
const motivos = validarAntesDePublicar({ n: itens.length, maxDataFase, semChave }, null);
if (motivos.length) { console.error('CIRCUIT BREAKER:', motivos.join('; ')); process.exit(1); }

// Verificação por amostragem de que a ligação oficial responde.
const amostra = itens.filter((_, k) => k % Math.ceil(itens.length / 5) === 0).slice(0, 5);
const verificacao = [];
for (const p of amostra) {
  try { const r = await fetch(URL_OFICIAL(p.id), { method: 'GET', headers: { 'user-agent': UA }, redirect: 'follow' }); verificacao.push([p.id, r.status]); }
  catch (e) { verificacao.push([p.id, String(e.message)]); }
}
console.log('VERIFICACAO_URL_OFICIAL', JSON.stringify(verificacao));

mkdirSync(SAIDA, { recursive: true });
writeFileSync(`${SAIDA}/iniciativas.json`, JSON.stringify(itens));
writeFileSync(`${SAIDA}/indice.json`, JSON.stringify(itens.map(paraIndice)));
writeFileSync(`${SAIDA}/meta.json`, JSON.stringify({
  legislatura: leg, total: itens.length, max_data_fase: maxDataFase,
  // Na reserva, "consultado em" é a data dos dados, não a do download: nunca
  // apresentar dados antigos como se fossem de hoje.
  fonte: fonteReserva ? 'openar' : 'ar',
  consultado_em: fonteReserva ?? descarregadoEm.slice(0, 10), descarregado_em: descarregadoEm, gerado_em: new Date().toISOString(),
  sha256: createHash('sha256').update(buf).digest('hex'), partidos: ordenarPartidos([...gps]),
}, null, 1));
// Estatísticas por grupo parlamentar (JSON/CSV estáticos; sem D1 nem Worker)
const cfgPath = new URL('./estatisticas.config.json', import.meta.url);
const cfgEst = existsSync(cfgPath) ? JSON.parse(readFileSync(cfgPath, 'utf8')) : {};
const sha256 = createHash('sha256').update(buf).digest('hex');
const est = calcularEstatisticas(normalizados, { dadosAte: maxDataFase, sha256, legislatura: leg }, cfgEst);
const dirEst = `${SAIDA}/estatisticas`; mkdirSync(dirEst, { recursive: true });
for (const [id, e] of Object.entries(est.envelopes)) {
  writeFileSync(`${dirEst}/${id}.json`, JSON.stringify(e));
  if (est.csv[id]) writeFileSync(`${dirEst}/${id}.csv`, est.csv[id]);
}
const mensal = calcularMensal(normalizados, { dadosAte: maxDataFase, sha256, legislatura: leg }, cfgEst);
mkdirSync(`${dirEst}/mensal`, { recursive: true });
for (const [ym, o] of Object.entries(mensal)) writeFileSync(`${dirEst}/mensal/${ym}.json`, JSON.stringify(o));
writeFileSync(`${dirEst}/_contexto.json`, JSON.stringify({ periodos: est.periodos, contexto_governo: est.contexto_governo ?? null, periodo_eleitoral: cfgEst.periodo_eleitoral ?? { ativo: false, ate: null } }));
console.log('estatisticas:', Object.keys(est.envelopes).join(','));
console.log(`escrito: ${itens.length} iniciativas em ${SAIDA}`);
