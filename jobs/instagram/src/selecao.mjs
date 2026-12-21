// Seleção editorial do Instagram (Fase A). Funções puras: decidem o que publicar hoje a partir dos dados do site e do estado da conta.
// Regra: 04-instagram/automacao-editorial.md (secção 0.1), aprovada pelo responsável em 2026-11-29.
export const TIPOS_LEI = ['Proposta de Lei', 'Projeto de Lei'];
export const ESTADOS_VOTACAO_OK = ['ok', 'inferido_unanime'];
const DIA = 86400000;
import { mesAnterior, ultimoDia } from './mensal.mjs';
const MESES_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const dataLisboa = (d) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const ms = (iso) => Date.parse(iso + 'T00:00:00Z');
export const diasEntre = (a, b) => Math.round((ms(b) - ms(a)) / DIA);
export const diaSemana = (iso) => (new Date(ms(iso)).getUTCDay() + 6) % 7; // 0 = segunda
export const segundaDe = (iso) => new Date(ms(iso) - diaSemana(iso) * DIA).toISOString().slice(0, 10);

export const rotuloIni = (i) => `${i.tipo} n.º ${i.numero}/XVII`;

/** Lei com decisão final, votação por partido validada e sem sinais de estado incerto. */
export function elegivelIndividual(i) {
  const v = i.votacao;
  if (!TIPOS_LEI.includes(i.tipo) || !v || !ESTADOS_VOTACAO_OK.includes(v.parse_estado)) return false;
  const final = i.decisao === 'aprovada' && /final global/i.test(v.fase) && /aprov/i.test(v.resultado);
  const rejeitada = i.decisao === 'rejeitada' && /rejeit/i.test(v.resultado);
  return final || rejeitada;
}

/** Ciclo de veto/reapreciação ou estado que contradiz a fase: o cartão de estado não é usado. */
export const SEM_ESTADO_IDS = ['315160', '315660', '315171'];
export const semCartaoEstado = (i) => SEM_ESTADO_IDS.includes(String(i.id)) || /veto|reaprecia/i.test(i.fase_atual ?? '');

/** Prioridade das leis por publicar (regra pública e objetiva, sem juízo de relevância): aprovadas em votação final global primeiro, depois rejeitadas; em cada grupo, a votação mais recente primeiro; desempate por id. */
export const porPrioridade = (a, b) => (b.decisao === 'aprovada') - (a.decisao === 'aprovada') || b.votacao.data.localeCompare(a.votacao.data) || String(a.id).localeCompare(String(b.id));

/** A lei já teve post individual (a legenda traz sempre «<rótulo>. Resultado da …»). */
export const temPostProprio = (i, postsIG) => postsIG.some((p) => (p.caption ?? '').includes(`${rotuloIni(i)}. Resultado da`));

/**
 * @param {{itens:object[], hoje:string, postsIG:{timestamp:string, caption:string}[], publicadosIds?:Set<string>, config:object}} a
 * @returns {{acao:'individual'|'resumo'|'nada', item?:object, semana?:object, motivo:string}}
 */
export function planear({ itens, hoje, postsIG, publicadosIds = new Set(), config, hora = '19', consultadoEm = null, vaiAVotos = null }) {
  if (config.modo_eleitoral) return { acao: 'nada', motivo: 'modo eleitoral ativo' };
  // Dia 1 = resumo mensal às 19h; a publicação normal do dia (lei ou resumo semanal) passa para as 14h.
  const dia1 = hoje.endsWith('-01');
  if (hora === '14' && !dia1) return { acao: 'nada', motivo: 'ronda das 14h só existe no dia 1' };
  if (hora === '19' && Number(hoje.slice(8)) <= 4) { // resumo mensal: dia 1 às 19h; se os dados não estiverem fechados, adia até 3 dias úteis
    const per = mesAnterior(hoje); const chave = `${per.ano}-${String(per.mes).padStart(2, '0')}`;
    const nome = `${MESES_PT[per.mes - 1]} de ${per.ano}`;
    const feito = postsIG.some((p) => (p.caption ?? '').startsWith(`Resumo de ${nome}`));
    if (chave >= (config.mensal_desde ?? '9999-99') && !feito) {
      if (consultadoEm && consultadoEm >= ultimoDia(per)) return { acao: 'mensal', per, motivo: `resumo mensal de ${nome}` };
      return { acao: 'nada', motivo: `resumo mensal de ${nome} adiado: dados ainda não fechados a ${ultimoDia(per)} (consultado ${consultadoEm})` };
    }
    if (dia1) return { acao: 'nada', motivo: 'dia 1, 19h: vez do resumo mensal (já publicado ou fora do âmbito)' };
  }
  if (config.sem_normais_ate && hoje <= config.sem_normais_ate) return { acao: 'nada', motivo: `publicações normais suspensas até ${config.sem_normais_ate} (lançamentos agendados e resumo mensal têm prioridade)` };
  const dow = diaSemana(hoje); // 0 = segunda ... 5 = sábado, 6 = domingo
  const posts = postsIG.map((p) => ({ dia: dataLisboa(new Date(p.timestamp)), caption: p.caption ?? '' }));
  if (posts.filter((p) => p.dia === hoje).length >= config.max_por_dia) return { acao: 'nada', motivo: 'já houve publicação hoje' };
  // "Vai a votos": 1 post no último dia útil antes de um dia de votações agendado pela AR (só informa a agenda; sem resultados nem opinião).
  // Máx. 1 por semana: com as 4 leis/semana ainda cabem 5 dias úteis, por isso não reduz o limite das leis.
  const jaVaiAVotosSemana = postsIG.some((p) => dataLisboa(new Date(p.timestamp)) >= segundaDe(hoje) && (p.caption ?? '').startsWith('Vai a votos'));
  if (config.vai_a_votos && hora === '19' && vaiAVotos && !jaVaiAVotosSemana) return { acao: 'vaivotos', dados: vaiAVotos, motivo: `vai a votos: votações a ${vaiAVotos.dia} (${vaiAVotos.leis.length} leis na ordem do dia)` };
  const seg = segundaDe(hoje);
  const daSemana = posts.filter((p) => p.dia >= seg);
  // Resumo semanal ao sábado (se for dia 1, sai às 14h; o mensal fica às 19h).
  const diaResumo = 5;
  if (dow === diaResumo && !daSemana.some((p) => /^Resumo da semana/.test(p.caption))) {
    const decididas = itens.filter((i) => ['aprovada', 'rejeitada'].includes(i.decisao) && i.decisao_data && i.decisao_data >= seg && i.decisao_data <= hoje);
    if (decididas.length) return { acao: 'resumo', semana: { inicio: seg, fim: hoje, itens: decididas, comPost: new Set(decididas.filter((i) => publicadosIds.has(String(i.id)) || temPostProprio(i, postsIG)).map((i) => String(i.id))) }, motivo: `resumo semanal (${decididas.length} decisões)` };
    return { acao: 'nada', motivo: 'sem decisões esta semana: não há resumo' };
  }
  if (dow > 4) return { acao: 'nada', motivo: 'fim de semana: só resumo semanal ou conteúdo agendado' };
  if (daSemana.filter((p) => / Resultado da /.test(p.caption)).length >= config.max_leis_por_semana) return { acao: 'nada', motivo: `limite de ${config.max_leis_por_semana} leis por semana atingido` };
  const jaFeito = (i) => publicadosIds.has(String(i.id)) || temPostProprio(i, postsIG);
  // Backlog com dados congelados (AR inacessível): a janela conta a partir da
  // data dos dados (consultadoEm), não de hoje — leis decididas dentro da
  // janela antes da congelação continuam publicáveis, com a data dos dados
  // transparente no cartão. Sem congelação, comportamento idêntico ao anterior.
  const atrasoDados = consultadoEm ? Math.min(30, Math.max(0, diasEntre(consultadoEm, hoje))) : 0; // teto 30d: backlog não vira arquivo infinito
  const janela = config.janela_individual_dias + atrasoDados;
  const cands = itens.filter((i) => elegivelIndividual(i) && diasEntre(i.votacao.data, hoje) >= 0 && diasEntre(i.votacao.data, hoje) <= janela && !jaFeito(i))
    .sort(porPrioridade);
  if (!cands.length) return { acao: 'nada', motivo: 'sem leis elegíveis por publicar' };
  return { acao: 'individual', item: cands[0], motivo: `${rotuloIni(cands[0])} (votada a ${cands[0].votacao.data}; ${cands.length} na fila)` };
}

/** Já publicado? Compara a 1.ª linha da legenda com os posts da conta; com 'nao_antes_de' só contam posts desse dia em diante (permite republicar uma versão corrigida com a mesma legenda). */
export function agendadoJaPublicado(a, postsIG, primeira) {
  return postsIG.some((p) => (p.caption ?? '').trim().startsWith(primeira) && (!a.nao_antes_de || dataLisboa(new Date(p.timestamp)) >= a.nao_antes_de));
}

/** Quantos posts de pacotes agendados (com 'primeira' = 1.ª linha da legenda) saíram hoje: não consomem o limite diário das publicações normais. */
export function postsDeAgendadosHoje(agendados, postsIG, hoje) {
  return postsIG.filter((p) => dataLisboa(new Date(p.timestamp)) === hoje && agendados.some((a) => agendadoJaPublicado(a, [p], a.primeira))).length;
}
