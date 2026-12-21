// Fonte de reserva: API openAR (api.openar.pt), espelho dos dados abertos da AR.
// Só é usada quando o site da AR está inacessível (ex.: HTTP 403 ao runner).
// O detalhe de cada iniciativa traz eventos, votações (com o `detalhe` bruto
// da AR) e autores, pelo que o mapeamento para o formato cru da AR é quase
// sem perdas e o resto do pipeline (normalize/export/estatísticas) não muda.
//
// Guardas (publicar dados errados/desatualizados é pior do que não publicar):
// - frescura: recusa se o `updatedAt` mais recente tiver mais de
//   `maxIdadeDias` dias (a openAR já ficou congelada vários dias);
// - completude: recusa se algum detalhe falhar ou vier sem eventos.
import { UA } from './descobrir.js';

export const OPENAR_BASE = 'https://api.openar.pt/v1';

/** Converte o detalhe openAR (include=autores,eventos.votacoes,eventos.comissoesFases) no formato cru da AR. */
export function paraRawAR(d) {
  const autores = Array.isArray(d.autores) ? d.autores : [];
  const outros = autores.filter((a) => a.tipo === 'outro' && a.nome);
  return {
    IniId: d.id,
    IniLeg: d.legislaturaId ?? '',
    IniNr: d.numero ?? null,
    IniTipo: d.tipo ?? '',
    IniDescTipo: d.tipoDesc ?? '',
    IniSel: d.sel ?? null,
    IniTitulo: d.titulo ?? '',
    IniLinkTexto: d.linkTexto || null,
    IniAutorGruposParlamentares: autores
      .filter((a) => a.tipo === 'grupo' && a.grupoParlamentar)
      .map((a) => ({ GP: a.grupoParlamentar })),
    IniAutorDeputados: autores
      .filter((a) => a.tipo === 'deputado')
      .map((a) => ({ GP: a.grupoParlamentar ?? '', nome: a.nome ?? '' })),
    // A AR tem um único IniAutorOutros; com vários "outro", o primeiro manda
    // (ex.: "PAR", "Governo"). "Grupos Parlamentares" acompanha autores GP e
    // não deve esconder um autor institucional real.
    IniAutorOutros: outros.length
      ? { nome: (outros.find((a) => a.nome !== 'Grupos Parlamentares') ?? outros[0]).nome, sigla: '' }
      : null,
    IniEventos: (Array.isArray(d.eventos) ? d.eventos : []).map((e) => ({
      EvtId: e.evtId ?? e.id ?? null,
      OevId: e.oevId ?? null,
      Fase: e.fase ?? '',
      CodigoFase: e.codigoFase ?? null,
      DataFase: e.dataFase ?? null,
      Comissao: (Array.isArray(e.comissoesFases) ? e.comissoesFases : [])
        .filter((c) => c.comissaoId != null)
        .map((c) => ({ IdComissao: c.comissaoId, Nome: c.nome ?? '', Competente: c.competente ? 'S' : 'N' })),
      Votacao: (Array.isArray(e.votacoes) ? e.votacoes : []).map((v) => ({
        id: v.id,
        data: v.data ?? null,
        resultado: v.resultado ?? null,
        // A AR usa a string 'unanime'; a openAR devolve booleano.
        unanime: v.unanime === true ? 'unanime' : null,
        detalhe: v.detalhe ?? null,
      })),
    })),
  };
}

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Descarrega todas as iniciativas da legislatura via openAR, já no formato cru da AR.
 * Limite da API: 100 pedidos/min/IP — o ritmo por omissão fica abaixo disso,
 * pelo que a legislatura completa (~2.500 iniciativas) demora ~28 min.
 * @returns {Promise<{iniciativas: object[], dadosAte: string}>} dadosAte = updatedAt mais recente (AAAA-MM-DD)
 */
export async function carregarOpenAR(leg, {
  fetchFn = fetch,
  base = OPENAR_BASE,
  pedidosPorMinuto = 90,
  concorrencia = 6,
  maxIdadeDias = Number(process.env.OPENAR_MAX_IDADE_DIAS ?? 3),
  // Opt-in explícito (só ronda Instagram): aceita dados congelados para publicar
  // backlog já decidido com data transparente. Site/resumos nunca definem isto,
  // para não regredirem face aos últimos dados bons.
  permitirCongelada = process.env.OPENAR_PERMITIR_CONGELADA === '1',
  agora = new Date(),
} = {}) {
  const intervaloMs = 60000 / pedidosPorMinuto;
  let proximoPedido = 0;
  async function pedir(url) {
    const espera = proximoPedido - Date.now();
    proximoPedido = Math.max(Date.now(), proximoPedido) + intervaloMs;
    if (espera > 0) await dormir(espera);
    const res = await fetchFn(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`openAR HTTP ${res.status} em ${url.replace(base, '')}`);
    return res.json();
  }

  // Lista completa (páginas de 200, o máximo da API).
  const resumo = [];
  for (let pagina = 1; ; pagina++) {
    const d = await pedir(`${base}/iniciativas?legislatura=${leg}&limit=200&page=${pagina}`);
    resumo.push(...d.data);
    if (resumo.length >= d.total || d.data.length === 0) break;
  }
  if (!resumo.length) throw new Error('openAR: lista de iniciativas vazia');

  const dadosAte = resumo.map((i) => (i.updatedAt ?? '').slice(0, 10)).filter(Boolean).sort().pop() ?? null;
  const idadeDias = dadosAte ? (agora - Date.parse(dadosAte + 'T00:00:00Z')) / 864e5 : Infinity;
  if (idadeDias > maxIdadeDias && !permitirCongelada) {
    throw new Error(`openAR: dados congelados em ${dadosAte} (${idadeDias.toFixed(1)} dias > limite ${maxIdadeDias}); recusado para não regredir face aos últimos dados bons`);
  }
  if (idadeDias > maxIdadeDias) console.warn(`aviso: openAR congelada em ${dadosAte} (${idadeDias.toFixed(1)} dias); aceite por OPENAR_PERMITIR_CONGELADA=1 (backlog com data transparente)`);

  // Detalhe de cada iniciativa (eventos/votações/autores/comissões).
  const detalhes = new Array(resumo.length);
  let cursor = 0;
  async function trabalhador() {
    while (cursor < resumo.length) {
      const i = cursor++;
      const id = resumo[i].id;
      const d = await pedir(`${base}/iniciativas/${id}?include=autores,eventos.votacoes,eventos.comissoesFases`);
      if (!Array.isArray(d.eventos) || !d.eventos.length) throw new Error(`openAR: iniciativa ${id} sem eventos`);
      detalhes[i] = paraRawAR(d);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concorrencia, resumo.length) }, trabalhador));
  return { iniciativas: detalhes, dadosAte };
}
