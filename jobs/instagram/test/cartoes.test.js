import test from 'node:test';
import assert from 'node:assert/strict';
import { carrosselLei, carrosselResumo } from '../src/cartoes.mjs';

const partidos = [
  ['BE', 'contra'], ['PCP', 'contra'], ['L', 'abstencao'], ['PAN', 'abstencao'], ['JPP', 'abstencao'],
  ['PSD', 'favor'], ['IL', 'favor'], ['CDS-PP', 'favor'], ['CH', 'contra'],
].map(([partido, posicao]) => ({ partido, posicoes: [{ posicao, n_deputados: null, inferido: false }], dividido: false }));
partidos.push({ partido: 'PS', posicoes: [{ posicao: 'contra', n_deputados: 2, inferido: false }, { posicao: 'abstencao', n_deputados: null, inferido: false }], dividido: true });
const lei = { id: '1', tipo: 'Proposta de Lei', numero: '72', titulo: 'Título', autor_tipo: 'GOVERNO', gps: [], marco: 'publicada', decisao: 'aprovada', decisao_data: '2026-10-21', fase_atual: 'Envio para promulgação', data_ultima_fase: '2026-11-25', comissao: { nome: 'Comissão X' }, votacao: { fase: 'Votação final global', data: '2026-10-21', resultado: 'Aprovado', parse_estado: 'ok', partidos } };

test('lei: 3 cartões, um alt por cartão, voto dividido descrito', () => {
  const p = carrosselLei(lei, { consultadoEm: '2026-11-29' });
  assert.equal(p.slides.length, 3); assert.equal(p.alt.length, 3); assert.equal(p.nomes.length, 3);
  assert.match(p.alt[1], /PS: abstenção \(2 contra\)/);
  assert.match(p.legenda, /contacto@pulsoaberto\.pt/);
  assert.doesNotMatch(p.legenda, /proton/);
});

test('lei com veto: sem cartão de estado e legenda coerente', () => {
  const p = carrosselLei({ ...lei, id: '315160' }, { consultadoEm: '2026-11-29' });
  assert.equal(p.slides.length, 2); assert.equal(p.alt.length, 2); assert.doesNotMatch(p.legenda, /cartão 3/);
});

test('partido desconhecido falha em vez de gerar gráfico errado', () => {
  const mau = { ...lei, votacao: { ...lei.votacao, partidos: [...partidos, { partido: 'XX', posicoes: [{ posicao: 'favor' }], dividido: false }] } };
  assert.throws(() => carrosselLei(mau, { consultadoEm: '2026-11-29' }), /sem lugares/);
});

test('resumo: contagens e período no mesmo mês', () => {
  const r = carrosselResumo({ inicio: '2026-10-26', fim: '2026-10-30', itens: [lei, { ...lei, id: '2', tipo: 'Projeto de Resolução', decisao: 'rejeitada' }] }, { consultadoEm: '2026-11-29' });
  assert.match(r.legenda, /26 a 30 de outubro/); assert.match(r.legenda, /decidiu 2 iniciativas: 1 aprovada e 1 rejeitada/);
  assert.equal(r.alt.length, 3); assert.match(r.legenda, /^Resumo da semana/);
});

test('tema escuro: cores e CSS próprios', () => {
  const p = carrosselLei(lei, { consultadoEm: '2026-11-29', tema: 'escuro' });
  assert.equal(p.tema, 'escuro'); assert.match(p.slides[1], /fill="#(2fb3bf|8b94a3|e07a3a|3a4553)"/);
  const c = carrosselLei(lei, { consultadoEm: '2026-11-29' });
  assert.equal(c.tema, 'claro'); assert.match(c.slides[1], /fill="#0e5e6b"/);
});

test('destaque: Orçamento do Estado tem moldura, nome e série próprios; lei normal não', () => {
  const oe = { ...lei, id: '110', numero: '110', titulo: 'Orçamento do Estado para 2027' };
  const d = carrosselLei(oe, { consultadoEm: '2026-11-29' });
  assert.equal(d.meta.serie, 'destaque'); assert.match(d.slides[0], /moldura/); assert.match(d.slides[0], /Orçamento do Estado 2027/);
  assert.match(d.legenda, /Destaque: Orçamento do Estado 2027/); assert.match(d.legenda, /Proposta de Lei n\.º 110\/XVII\. Resultado da/);
  const n = carrosselLei(lei, { consultadoEm: '2026-11-29' });
  assert.equal(n.meta.serie, 'lei'); assert.doesNotMatch(n.slides[0], /moldura/); assert.match(n.slides[0], /PROPOSTA DE LEI|Proposta de Lei · Governo/);
});

test('tema por série: lei claro; destaque e resumo escuro', () => {
  const oe = { ...lei, id: '110', numero: '110', titulo: 'Orçamento do Estado para 2027' };
  assert.equal(carrosselLei(lei, { consultadoEm: '2026-11-29' }).tema, 'claro');
  assert.equal(carrosselLei(oe, { consultadoEm: '2026-11-29' }).tema, 'escuro');
  assert.equal(carrosselResumo({ inicio: '2026-10-26', fim: '2026-10-30', itens: [lei] }, { consultadoEm: '2026-11-29' }).tema, 'escuro');
});

test('resumo mensal a partir do JSON do site: com e sem n mínimo', async () => {
  const { estatisticasDeSite } = await import('../src/mensal.mjs');
  const { carrosselMensal } = await import('../src/cartoes.mjs');
  const ps = ['BE', 'PCP', 'L', 'PAN', 'JPP', 'PS', 'PSD', 'IL', 'CDS-PP', 'CH'];
  const mk = (n) => ({ mes: '2026-12', mes_incompleto: false, decisoes_no_mes: { por_tipo: { lei: { aprovada: 4, rejeitada: 2 }, resolucao: { aprovada: 3, rejeitada: 5 } } },
    blocos: { posicoes: { dados: { n_votacoes_principais: n, partidos: ps.map((p) => ({ partido: p, n, contagens: { favor: n, abstencao: 0, contra: 0 } })) } },
      concordancia: { dados: { pares: [{ a: 'BE', b: 'PCP', n, coincide: 80.4 }] } } } });
  const grande = carrosselMensal(estatisticasDeSite(mk(14), { ano: 2026, mes: 12 }), { consultadoEm: '2027-01-01' });
  assert.equal(grande.slides.length, 5); assert.match(grande.legenda, /^Resumo de dezembro de 2026/); assert.equal(grande.alt.length, 5);
  assert.equal(grande.meta.serie, 'explica'); assert.equal(grande.tema, 'escuro');
  const pequeno = carrosselMensal(estatisticasDeSite(mk(3), { ano: 2026, mes: 12 }), { consultadoEm: '2027-01-01' });
  assert.equal(pequeno.slides.length, 3); assert.equal(pequeno.alt.length, 3);
});

test('resumo mensal reduzido (poucas votações): decisões + entradas, com a data real dos dados', async () => {
  const { estatisticasDeSite } = await import('../src/mensal.mjs');
  const { carrosselMensal } = await import('../src/cartoes.mjs');
  const j = { mes_incompleto: false, dados_ate: '2026-11-27', decisoes_no_mes: { por_tipo: { lei: { aprovada: 1, rejeitada: 0 } } },
    blocos: { decisao: { n: { iniciativas: 55 }, dados: { autores: [{ autor: 'PCP', n: 4 }, { autor: 'GOVERNO', n: 3 }] } }, posicoes: { dados: { n_votacoes_principais: 1, partidos: [] } }, concordancia: { dados: { pares: [] } } } };
  const p = carrosselMensal(estatisticasDeSite(j, { ano: 2026, mes: 11 }), { consultadoEm: '2026-12-01' });
  assert.equal(p.slides.length, 4); assert.deepEqual(p.nomes, ['01-capa', '02-decisoes', '03-o-que-entrou', '04-leitura']);
  assert.match(p.legenda, /Dados até 27 de novembro de 2026/); assert.match(p.legenda, /55 iniciativas/); assert.equal(p.alt.length, 4);
  assert.doesNotMatch(p.alt[0], /1 votações/);
});

test('resumo: muitas leis passam a 2 slides de leis, com marca de post próprio', () => {
  const leis = Array.from({ length: 9 }, (_, k) => ({ ...lei, id: String(100 + k), numero: String(100 + k), decisao: 'rejeitada' }));
  const r = carrosselResumo({ inicio: '2026-10-26', fim: '2026-10-30', itens: leis, comPost: new Set(['100']) }, { consultadoEm: '2026-11-29' });
  assert.equal(r.slides.length, 4); assert.equal(r.alt.length, 4); assert.deepEqual(r.nomes, ['01-resumo', '02-leis', '03-leis', '04-resolucoes']);
  assert.match(r.slides[1], /com post próprio/); assert.doesNotMatch(r.slides[2], /com post próprio/);
});
