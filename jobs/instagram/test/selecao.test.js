import test from 'node:test';
import assert from 'node:assert/strict';
import { planear, elegivelIndividual, semCartaoEstado, segundaDe } from '../src/selecao.mjs';

const cfg = { modo_eleitoral: false, max_por_dia: 1, max_leis_por_semana: 4, janela_individual_dias: 14 };
const lei = (id, data, extra = {}) => ({ id: String(id), tipo: 'Projeto de Lei', numero: String(id), titulo: 'T' + id, decisao: 'rejeitada', decisao_data: data, fase_atual: 'Arquivo', votacao: { fase: 'Votação na generalidade', data, resultado: 'Rejeitado', parse_estado: 'ok', partidos: [] }, ...extra });

test('elegível: rejeitada ou final global aprovada; não a generalidade aprovada nem resoluções', () => {
  assert.equal(elegivelIndividual(lei(1, '2026-11-10')), true);
  assert.equal(elegivelIndividual(lei(2, '2026-11-10', { decisao: 'aprovada', votacao: { fase: 'Votação final global', data: '2026-11-10', resultado: 'Aprovado', parse_estado: 'ok' } })), true);
  assert.equal(elegivelIndividual(lei(3, '2026-11-10', { decisao: null, votacao: { fase: 'Votação na generalidade', data: '2026-11-10', resultado: 'Aprovado', parse_estado: 'ok' } })), false);
  assert.equal(elegivelIndividual(lei(4, '2026-11-10', { tipo: 'Projeto de Resolução' })), false);
  assert.equal(elegivelIndividual(lei(5, '2026-11-10', { votacao: { ...lei(5, 'x').votacao, parse_estado: 'incerto' } })), false);
});

test('mais recente primeiro e janela', () => {
  const itens = [lei(1, '2026-11-10'), lei(2, '2026-11-05'), lei(3, '2026-10-01')];
  const p = planear({ itens, hoje: '2026-11-11', postsIG: [], config: cfg }); // quarta
  assert.equal(p.acao, 'individual'); assert.equal(p.item.id, '1'); // mais recente; 3 está fora da janela
});

test('1 por dia, limite semanal e não repete', () => {
  const itens = [lei(1, '2026-11-10'), lei(2, '2026-11-10')];
  const hoje = '2026-11-12';
  assert.equal(planear({ itens, hoje, postsIG: [{ timestamp: '2026-11-12T08:00:00Z', caption: 'x' }], config: cfg }).acao, 'nada');
  const quatro = [9, 8, 7, 6].map((d) => ({ timestamp: `2026-11-0${d === 9 ? 9 : 9}T10:00:00Z`, caption: 'a. Resultado da x' }));
  assert.equal(planear({ itens, hoje, postsIG: quatro, config: cfg }).acao, 'nada');
  const feito = [{ timestamp: '2026-11-11T10:00:00Z', caption: 'Projeto de Lei n.º 1/XVII. Resultado da votação' }];
  assert.equal(planear({ itens, hoje, postsIG: feito, config: cfg }).item.id, '2');
});

test('sábado: resumo semanal, só uma vez e só com decisões; sexta é dia normal', () => {
  const itens = [lei(1, '2026-11-10')];
  const sabado = '2026-11-14';
  assert.equal(segundaDe(sabado), '2026-11-09');
  assert.equal(planear({ itens, hoje: sabado, postsIG: [], config: cfg }).acao, 'resumo');
  assert.equal(planear({ itens, hoje: sabado, postsIG: [{ timestamp: '2026-11-12T18:00:00Z', caption: 'Resumo da semana' }], config: cfg }).acao, 'nada'); // fim de semana: só resumo
  assert.equal(planear({ itens: [], hoje: sabado, postsIG: [], config: cfg }).acao, 'nada');
  assert.equal(planear({ itens, hoje: '2026-11-13', postsIG: [], config: cfg }).acao, 'individual'); // sexta
});

test('dia 1: normal às 14h, 19h reservada ao resumo mensal; fora do dia 1 não há ronda das 14h', () => {
  const sab = [lei(1, '2027-04-28')]; // 1 mai 2027 = sábado
  assert.equal(planear({ itens: sab, hoje: '2027-05-01', postsIG: [], config: cfg, hora: '14' }).acao, 'resumo');
  assert.equal(planear({ itens: sab, hoje: '2027-05-01', postsIG: [], config: cfg, hora: '19' }).acao, 'nada');
  const util = [lei(1, '2026-12-01')]; // 1 dez 2026 = terça
  assert.equal(planear({ itens: [lei(1, '2026-11-25')], hoje: '2026-12-01', postsIG: [], config: cfg, hora: '14' }).acao, 'individual');
  assert.equal(planear({ itens: util, hoje: '2026-12-01', postsIG: [], config: cfg, hora: '19' }).acao, 'nada');
  assert.equal(planear({ itens: sab, hoje: '2027-05-02', postsIG: [], config: cfg, hora: '14' }).acao, 'nada'); // domingo dia 2, não é dia 1
  assert.equal(planear({ itens: [lei(1, '2026-11-25')], hoje: '2026-12-02', postsIG: [], config: cfg, hora: '14' }).acao, 'nada');
  assert.equal(planear({ itens: sab, hoje: '2027-08-01', postsIG: [], config: cfg, hora: '19' }).acao, 'nada'); // domingo dia 1: 19h é do mensal
});

test('fim de semana, modo eleitoral e veto', () => {
  assert.equal(planear({ itens: [lei(1, '2026-11-10')], hoje: '2026-11-15', postsIG: [], config: cfg }).acao, 'nada');
  assert.equal(planear({ itens: [lei(1, '2026-11-10')], hoje: '2026-11-11', postsIG: [], config: { ...cfg, modo_eleitoral: true } }).acao, 'nada');
  assert.equal(semCartaoEstado(lei(315160, '2026-11-10')), true);
  assert.equal(semCartaoEstado(lei(7, '2026-11-10', { fase_atual: 'Reapreciação após veto' })), true);
});

test('resumo mensal: dia 1 às 19h com dados fechados; adia se dados antigos; só uma vez; só desde mensal_desde', () => {
  const c = { ...cfg, mensal_desde: '2026-11' };
  const base = { itens: [lei(1, '2026-11-25')], postsIG: [], config: c, hora: '19' };
  assert.equal(planear({ ...base, hoje: '2026-12-01', consultadoEm: '2026-12-01' }).acao, 'mensal');
  assert.deepEqual(planear({ ...base, hoje: '2026-12-01', consultadoEm: '2026-12-01' }).per, { ano: 2026, mes: 11 });
  assert.equal(planear({ ...base, hoje: '2026-12-01', consultadoEm: '2026-11-27' }).acao, 'nada'); // dados não fechados
  assert.equal(planear({ ...base, hoje: '2026-12-02', consultadoEm: '2026-12-02' }).acao, 'mensal'); // adiado 1 dia
  assert.notEqual(planear({ ...base, hoje: '2026-12-02', consultadoEm: '2026-12-02', postsIG: [{ timestamp: '2026-12-01T19:00:00Z', caption: 'Resumo de novembro de 2026: x' }] }).acao, 'mensal');
  assert.notEqual(planear({ ...base, hoje: '2026-11-01', consultadoEm: '2026-11-01' }).acao, 'mensal'); // outubro: antes de mensal_desde
  assert.equal(planear({ ...base, hoje: '2026-12-07', consultadoEm: '2026-12-07' }).acao, 'individual'); // depois de 4 dias já não
});

import { agendadoJaPublicado, postsDeAgendadosHoje, dataLisboa } from '../src/selecao.mjs';
test('agendado: post antigo com a mesma 1.ª linha, anterior a nao_antes_de, não conta como publicado', () => {
  const a = { nao_antes_de: '2026-12-05', primeira: 'Orçamento do Estado para 2027' };
  const antigo = { timestamp: '2026-12-02T18:00:00+0000', caption: 'Orçamento do Estado para 2027\n\nDestaque' };
  const novo = { timestamp: '2026-12-05T14:01:00+0000', caption: 'Orçamento do Estado para 2027\n\nDestaque' };
  assert.equal(agendadoJaPublicado(a, [antigo], a.primeira), false);
  assert.equal(agendadoJaPublicado(a, [antigo, novo], a.primeira), true);
  assert.equal(postsDeAgendadosHoje([a], [antigo, novo], '2026-12-05'), 1);
  assert.equal(postsDeAgendadosHoje([a], [antigo], '2026-12-05'), 0);
});

test('prioridade: aprovadas primeiro, depois a mais recente; janela de 7 dias', () => {
  const aprov = (id, data) => lei(id, data, { decisao: 'aprovada', votacao: { fase: 'Votação final global', data, resultado: 'Aprovado', parse_estado: 'ok', partidos: [] } });
  const c7 = { ...cfg, janela_individual_dias: 7 };
  const itens = [lei(1, '2026-12-11'), lei(2, '2026-12-08'), aprov(3, '2026-12-08'), lei(4, '2026-12-01')];
  const p = planear({ itens, hoje: '2026-12-14', postsIG: [], config: c7 }); // segunda
  assert.equal(p.item.id, '3'); // aprovada à frente, mesmo mais antiga
  const feitas = [{ timestamp: '2026-12-14T19:00:00Z', caption: 'Projeto de Lei n.º 3/XVII. Resultado da votação' }];
  assert.equal(planear({ itens, hoje: '2026-12-15', postsIG: feitas, config: c7 }).item.id, '1'); // depois a mais recente
  const so = [lei(4, '2026-12-01')];
  assert.equal(planear({ itens: so, hoje: '2026-12-14', postsIG: [], config: c7 }).acao, 'nada'); // 13 dias: fora da janela
});

test('resumo semanal marca as leis com post próprio', () => {
  const itens = [lei(1, '2026-11-10'), lei(2, '2026-11-11')];
  const postsIG = [{ timestamp: '2026-11-12T19:00:00Z', caption: 'Projeto de Lei n.º 1/XVII. Resultado da votação' }];
  const p = planear({ itens, hoje: '2026-11-14', postsIG, config: cfg });
  assert.equal(p.acao, 'resumo'); assert.deepEqual([...p.semana.comPost], ['1']);
});

test('backlog com dados congelados: janela conta da data dos dados (teto 30d)', () => {
  const itens = [lei(1, '2026-12-04')];
  const base = { itens, postsIG: [], config: { ...cfg, janela_individual_dias: 7 } };
  // Dados de 11/12, hoje 22/12: votação há 18 dias, mas dentro da janela à data dos dados.
  assert.equal(planear({ ...base, hoje: '2026-12-22', consultadoEm: '2026-12-11' }).acao, 'individual');
  // Sem congelação (dados de hoje), fora da janela: nada.
  assert.equal(planear({ ...base, hoje: '2026-12-22', consultadoEm: '2026-12-22' }).acao, 'nada');
  // Congelação >30d não estende mais: votação de 04/12 com dados de 11/12 já não sai em fevereiro.
  assert.equal(planear({ ...base, hoje: '2027-02-15', consultadoEm: '2026-12-11' }).acao, 'nada');
});
