import test from 'node:test';
import assert from 'node:assert/strict';
import { escolher, legendaReel, hookReel, linhasHook, coresHook } from '../src.mjs';
const T = (s) => Date.parse(s + 'T12:00:00Z');
test('escolhe o carrossel mais recente com pelo menos 1 dia e ainda sem Reel', () => {
  const r = escolher({ posts: ['2026-12-02-a', '2026-12-04-b', '2026-12-11-c'], reels: [], agora: T('2026-12-12') });
  assert.equal(r.post, '2026-12-11-c');
});
test('não repete um carrossel já convertido', () => {
  const r = escolher({ posts: ['2026-12-10-a'], reels: ['2026-12-11-2026-12-10-a'], agora: T('2026-12-14') });
  assert.match(r.motivo, /sem carrossel/);
});
test('respeita intervalo mínimo e máximo semanal', () => {
  assert.match(escolher({ posts: ['2026-12-08-a'], reels: ['2026-12-11-x'], agora: T('2026-12-12') }).motivo, /menos de 2 dias/);
  assert.match(escolher({ posts: ['2026-12-01-a'], reels: ['2026-12-06-x', '2026-12-08-y', '2026-12-10-z'], agora: T('2026-12-12') }).motivo, /3 Reels/);
});
test('ignora carrosséis demasiado antigos', () => {
  assert.match(escolher({ posts: ['2026-11-01-a'], reels: [], agora: T('2026-12-12') }).motivo, /sem carrossel/);
});
test('legenda do Reel difere da do carrossel e mantém as hashtags no fim', () => {
  const l = 'Texto.\n\nFonte: AR.\n\n#a #b';
  const o = legendaReel(l);
  assert.notEqual(o.trim(), l);
  assert.ok(o.trim().endsWith('#a #b'));
});

test('hook: lei aprovada pergunta pela consequência', () => {
  const l = 'Cria a contribuição X\n\nProposta de Lei n.º 106/XVII. Resultado da votação final global: aprovado, na Assembleia da República, em 10 de dezembro de 2026.';
  assert.equal(hookReel(l, '2026-12-10-377190'), 'O que muda com esta lei aprovada?');
});
test('hook: proposta rejeitada pergunta quem votou contra', () => {
  const l = 'Consagra Y\n\nProjeto de Lei n.º 825/XVII. Resultado da votação na generalidade: rejeitado, na Assembleia da República.';
  assert.equal(hookReel(l, '2026-12-02-377404'), 'Esta proposta foi rejeitada. Quem votou contra?');
});
test('hook: resumo semanal/mensal não é confundido com as contagens de aprovadas/rejeitadas', () => {
  const s = 'Resumo da semana (7 a 12 de dezembro): a Assembleia da República decidiu 22 iniciativas: 12 aprovadas e 10 rejeitadas.';
  assert.equal(hookReel(s, '2026-12-12-resumo-semanal'), 'O que a Assembleia decidiu esta semana?');
  const m = 'Resumo de novembro de 2026: a Assembleia da República decidiu 1 iniciativa.';
  assert.equal(hookReel(m, '2026-11-30-resumo-mensal'), 'O que a Assembleia decidiu este mês?');
});
test('hook: decisão aprovada que não é lei e caso genérico', () => {
  assert.equal(hookReel('Projeto de Resolução n.º 1/XVII. Resultado da votação: aprovado.'), 'O que muda com esta decisão aprovada?');
  assert.equal(hookReel('Texto institucional sem votação.'), 'O que foi decidido na Assembleia?');
});
test('legenda do Reel começa com a pergunta do hook, sem duplicar, hashtags no fim', () => {
  const l = 'Título\n\nProjeto de Lei n.º 1/XVII. Resultado da votação: rejeitado.\n\n#a #b';
  const o = legendaReel(l, '2026-12-02-x');
  assert.ok(o.startsWith('Esta proposta foi rejeitada. Quem votou contra?\n\nTítulo'));
  assert.ok(o.trim().endsWith('#a #b'));
  assert.equal(legendaReel(o, '2026-12-02-x').split('Quem votou contra?').length - 1, 1);
});
test('linhas do hook: no máximo 2, equilibradas, sem cortar palavras nem exceder 30 caracteres', () => {
  for (const h of ['O que muda com esta lei aprovada?', 'Esta proposta foi rejeitada. Quem votou contra?', 'O que a Assembleia decidiu esta semana?', 'O que foi decidido na Assembleia?']) {
    const linhas = linhasHook(h);
    assert.ok(linhas.length >= 1 && linhas.length <= 2, h);
    assert.equal(linhas.join(' '), h);
    for (const linha of linhas) assert.ok(linha.length <= 30, linha);
  }
});
test('cores do hook invertem com o tema da capa (contraste alto nos dois temas)', () => {
  assert.deepEqual(coresHook('0x0b1b24'), { fundo: '0xFFFFFF', texto: '0x0B1B24' });
  assert.deepEqual(coresHook('0xf4f1ea'), { fundo: '0x0B1B24', texto: '0xFFFFFF' });
});

test('idade conta da publicação, não da data da pasta (backlog não expira)', () => {
  // Votação 01/11, publicado 10/12: a 12/12 tem 2 dias de publicado, não 41 da pasta.
  const r = escolher({ posts: [{ nome: '2026-11-01-a', publicado_em: '2026-12-10' }], reels: [], agora: T('2026-12-12') });
  assert.equal(r.post, '2026-11-01-a');
  // Sem publicado_em, mantém comportamento antigo (data da pasta).
  assert.match(escolher({ posts: [{ nome: '2026-11-01-a', publicado_em: null }], reels: [], agora: T('2026-12-12') }).motivo, /sem carrossel/);
});
