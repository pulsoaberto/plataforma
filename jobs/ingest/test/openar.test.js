import test from 'node:test';
import assert from 'node:assert/strict';
import { paraRawAR, carregarOpenAR } from '../src/openar.js';
import { normalizarIniciativa, PARTIDOS_CONHECIDOS } from '../src/normalize.js';

const ctx = { partidos: new Set(PARTIDOS_CONHECIDOS), representados: PARTIDOS_CONHECIDOS };

// Detalhe openAR sintético no formato real da API (include=autores,eventos.votacoes,eventos.comissoesFases).
const detalhe = (extra = {}) => ({
  id: 377454, legislaturaId: 'XVII', numero: '850', tipo: 'J', tipoDesc: 'Projeto de Lei',
  titulo: 'Título de teste', dataEntrada: '2026-12-03', estado: 'Entrada',
  linkTexto: 'http://app.parlamento.pt/webutils/docs/doc.pdf?path=abc&fich=texto.docx&Inline=true',
  sel: '2', updatedAt: '2026-12-11T23:00:27.907Z',
  autores: [
    { id: 1, iniciativaId: 377454, tipo: 'deputado', deputadoId: 1, grupoParlamentar: 'BE', nome: 'Deputada Exemplo' },
    { id: 2, iniciativaId: 377454, tipo: 'grupo', deputadoId: null, grupoParlamentar: 'BE', nome: 'BE' },
    { id: 3, iniciativaId: 377454, tipo: 'outro', deputadoId: null, grupoParlamentar: null, nome: 'Grupos Parlamentares' },
  ],
  eventos: [
    { id: 10, evtId: 100, oevId: 1000, fase: 'Entrada', codigoFase: '10', dataFase: '2026-12-03', votacoes: [], comissoesFases: [] },
    { id: 11, evtId: 101, oevId: 1001, fase: 'Baixa comissão para discussão', codigoFase: '20', dataFase: '2026-12-04',
      votacoes: [], comissoesFases: [{ comissaoId: 62, nome: 'Comissão de Exemplo', competente: true }] },
    { id: 12, evtId: 102, oevId: 1002, fase: 'Votação na generalidade', codigoFase: '30', dataFase: '2026-12-09',
      comissoesFases: [],
      votacoes: [{ id: '193425', data: '2026-12-09', resultado: 'Aprovado', unanime: false,
        detalhe: 'A Favor: <I>CH</I>, <I> PS</I>, <I> BE</I><BR>Contra:<I>PSD</I>, <I> IL</I>, <I> CDS-PP</I>' }] },
  ],
  ...extra,
});

test('paraRawAR mapeia autores, eventos, comissão e votação bruta', () => {
  const raw = paraRawAR(detalhe());
  assert.equal(raw.IniId, 377454);
  assert.equal(raw.IniLeg, 'XVII');
  assert.deepEqual(raw.IniAutorGruposParlamentares, [{ GP: 'BE' }]);
  assert.deepEqual(raw.IniAutorDeputados, [{ GP: 'BE', nome: 'Deputada Exemplo' }]);
  assert.equal(raw.IniAutorOutros.nome, 'Grupos Parlamentares');
  assert.equal(raw.IniEventos.length, 3);
  assert.deepEqual(raw.IniEventos[1].Comissao, [{ IdComissao: 62, Nome: 'Comissão de Exemplo', Competente: 'S' }]);
  assert.equal(raw.IniEventos[2].Votacao[0].unanime, null);
  assert.match(raw.IniEventos[2].Votacao[0].detalhe, /A Favor/);
});

test('raw openAR normaliza igual ao raw AR: votação por partido e comissão', () => {
  const n = normalizarIniciativa(paraRawAR(detalhe()), ctx);
  assert.equal(n.ini.autor_tipo, 'GP');
  assert.equal(n.ini.data_entrada, '2026-12-03');
  assert.equal(n.ini.data_ultima_fase, '2026-12-09');
  assert.equal(n.comissao.nome, 'Comissão de Exemplo');
  const pos = Object.fromEntries(n.votacoes_partido.map((l) => [l.partido, l.posicao]));
  assert.deepEqual(pos, { CH: 'favor', PS: 'favor', BE: 'favor', PSD: 'contra', IL: 'contra', 'CDS-PP': 'contra' });
  assert.equal(n.votacoes[0].parse_estado, 'ok');
});

test('unanime booleano vira a string da AR e infere posições', () => {
  const d = detalhe();
  d.eventos[2].votacoes[0] = { id: 'v9', data: '2026-12-09', resultado: 'Aprovado', unanime: true, detalhe: null };
  const n = normalizarIniciativa(paraRawAR(d), ctx);
  assert.equal(n.votacoes[0].unanime, 1);
  assert.equal(n.votacoes[0].parse_estado, 'inferido_unanime');
  assert.equal(n.votacoes_partido.length, PARTIDOS_CONHECIDOS.length);
});

test('autor institucional não é escondido por "Grupos Parlamentares"', () => {
  const d = detalhe({ autores: [
    { tipo: 'outro', grupoParlamentar: null, nome: 'Grupos Parlamentares' },
    { tipo: 'outro', grupoParlamentar: null, nome: 'Governo' },
  ] });
  const raw = paraRawAR(d);
  assert.equal(raw.IniAutorOutros.nome, 'Governo');
  assert.equal(normalizarIniciativa(raw, ctx).ini.autor_tipo, 'GOVERNO');
});

const fetchFalso = (updatedAt) => async (url) => {
  const json = (o) => ({ ok: true, status: 200, json: async () => o });
  if (url.includes('/iniciativas?')) return json({ data: [{ id: 377454, updatedAt }], total: 1, page: 1, limit: 200 });
  return json(detalhe({ updatedAt }));
};

test('carregarOpenAR devolve raw AR e dadosAte quando fresco', async () => {
  const { iniciativas, dadosAte } = await carregarOpenAR('XVII', {
    fetchFn: fetchFalso('2026-12-20T23:00:00.000Z'), pedidosPorMinuto: 60000, agora: new Date('2026-12-21T12:00:00Z'),
  });
  assert.equal(iniciativas.length, 1);
  assert.equal(iniciativas[0].IniId, 377454);
  assert.equal(dadosAte, '2026-12-20');
});

test('carregarOpenAR recusa dados congelados (guarda de frescura)', async () => {
  await assert.rejects(
    carregarOpenAR('XVII', {
      fetchFn: fetchFalso('2026-12-11T23:00:28.152Z'), pedidosPorMinuto: 60000, agora: new Date('2026-12-21T12:00:00Z'),
    }),
    /dados congelados em 2026-12-11/,
  );
});

test('carregarOpenAR recusa detalhe sem eventos (completude)', async () => {
  const fetchFn = async (url) => {
    const json = (o) => ({ ok: true, status: 200, json: async () => o });
    if (url.includes('/iniciativas?')) return json({ data: [{ id: 1, updatedAt: '2026-12-20T00:00:00Z' }], total: 1 });
    return json(detalhe({ eventos: [] }));
  };
  await assert.rejects(
    carregarOpenAR('XVII', { fetchFn, pedidosPorMinuto: 60000, agora: new Date('2026-12-21T12:00:00Z') }),
    /sem eventos/,
  );
});

test('carregarOpenAR aceita congelada só com opt-in permitirCongelada (backlog IG)', async () => {
  const { dadosAte } = await carregarOpenAR('XVII', {
    fetchFn: fetchFalso('2026-12-11T23:00:28.152Z'), pedidosPorMinuto: 60000,
    agora: new Date('2026-12-21T12:00:00Z'), permitirCongelada: true,
  });
  assert.equal(dadosAte, '2026-12-11');
});
