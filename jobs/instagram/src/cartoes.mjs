// Geração dos cartões (1080x1350 JPEG), legenda e alt text. Layout aprovado em 2026-11-29 (3 cartões por proposta).
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ORDEM_PARTIDOS, ordenarPartidos } from '@pulso/shared';
import { rotuloIni, semCartaoEstado } from './selecao.mjs';
import { N_MIN_BLOCO, N_MIN_PAR } from './mensal.mjs';
import { diaPt, primeiraLinha } from './agenda.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.join(AQUI, '..');
const W = 1080, H = 1350, HANDLE = '@pulsoaberto.pt', CONTACTO = 'contacto@pulsoaberto.pt';
export const LINK_NA_BIO = true;
const COMP = JSON.parse(readFileSync(path.join(RAIZ, 'dados', 'composicao-ar-xvii.json'), 'utf8'));
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const dataPt = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]} de ${y}`; };
const diaMes = (iso) => { const [, m, d] = iso.split('-').map(Number); return `${d} de ${MESES[m - 1]}`; };
const POS = { favor: ['A favor', 'pf'], abstencao: ['Abstenção', 'pa'], contra: ['Contra', 'pc'] };
let TEMA = 'claro'; // definido por carrosselLei/carrosselResumo (construção síncrona)
const COR_TEMAS = { claro: { favor: '#0e5e6b', abstencao: '#6b7280', contra: '#c0561a', nd: '#d9d5c8' }, escuro: { favor: '#2fb3bf', abstencao: '#8b94a3', contra: '#e07a3a', nd: '#3a4553' } };
const DARK_CSS = ':root{--bg:#0e141b;--ink:#f3f1ea;--mute:#a3acb8;--line:#2a3440;--card:#16202b;--t:#3fb6c0;--a:#e08a4a}.pf{background:#1b8c99}.pa{background:#6b7280}.pc{background:#c8622a}.pd{background:#3a4553;color:#f3f1ea!important}.lbl{color:#f3f1ea}';
const escurece = (svg) => TEMA === 'escuro' ? svg.replace(/#111827/gi, '#F3F1EA').replace(/#4B5563/gi, '#A3ACB8').replace(/#0E7C86/gi, '#3FB6C0') : svg;
const MARCOS = { entrada: 'Entrada', debate: 'Em debate', em_comissao: 'Em comissão', votada_generalidade: 'Votada na generalidade', votada_final: 'Votada na final global', encerrada: 'Encerrada', publicada: 'Publicada' };

const fonte = (ficheiro, peso) => `@font-face{font-family:"Inter";font-weight:${peso};src:url(data:font/otf;base64,${readFileSync(path.join(RAIZ, 'assets', 'fonts', ficheiro)).toString('base64')})}`;
const FONTES = [fonte('Inter-Medium.otf', 500), fonte('Inter-Bold.otf', 700), fonte('Inter-ExtraBold.otf', 800)].join('');
const simbolo = (px) => escurece(readFileSync(path.join(RAIZ, 'assets', 'simbolo-pulso-aberto.svg'), 'utf8')).replace(/ width="120" height="120"/, ` width="${px}" height="${px}"`);
const institucional = () => escurece(readFileSync(path.join(RAIZ, 'assets', 'rodape-institucional-compacto.svg'), 'utf8')).replace(/ width="438" height="80"/, ' width="360" height="66"');

const CSS = `${FONTES}
:root{--bg:#f7f5ef;--ink:#111827;--mute:#5b6370;--line:#dcd8cc;--card:#fff;--t:#0e7c86;--a:#c4601a}
*{box-sizing:border-box;margin:0;padding:0}
body{width:${W}px;height:${H}px;background:var(--bg);color:var(--ink);font-family:"Inter",sans-serif;font-weight:500;position:relative;overflow:hidden}
.pad{position:absolute;inset:0;padding:110px 84px 170px;display:flex;flex-direction:column;justify-content:center}
.kicker{font-size:28px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--t);margin-bottom:28px}
.foot{position:absolute;left:0;right:0;bottom:0;height:120px;border-top:2px solid var(--line);padding:0 84px;display:flex;align-items:center;justify-content:space-between;font-size:25px;color:var(--mute)}
.foot .h{display:flex;align-items:center;gap:14px;font-weight:800;color:var(--ink)}
.tag{display:inline-flex;align-items:center;gap:16px;border:2px solid var(--t);color:var(--t);border-radius:14px;padding:10px 22px 10px 16px;font-size:26px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;margin-bottom:30px}
.moldura{position:absolute;top:36px;left:36px;right:36px;bottom:156px;border:3px solid var(--t);border-radius:18px;pointer-events:none}.moldura:after{content:"";position:absolute;inset:9px;border:1.5px solid var(--t);border-radius:10px}
.dest-nome{font-size:84px;line-height:1.02;font-weight:800;letter-spacing:-.01em;color:var(--t);text-transform:uppercase;margin-bottom:34px}
.dots{display:flex;gap:10px}.dots i{width:14px;height:14px;border-radius:50%;background:var(--line)}.dots i.on{background:var(--t)}
.res{display:inline-block;font-size:34px;font-weight:800;color:#fff;padding:14px 30px;border-radius:999px;margin-bottom:34px}
.tt{font-size:60px;line-height:1.12;font-weight:800;letter-spacing:-.01em}
.meta{font-size:30px;color:var(--mute);margin-top:30px;line-height:1.35}
.pill{font-size:30px;font-weight:800;padding:8px 22px;border-radius:999px;color:#fff;white-space:nowrap}
.pf{background:#0e5e6b}.pa{background:#6b7280}.pc{background:#c0561a}.pd{background:#d9d5c8;color:#111827!important}
.hp{display:grid;grid-template-columns:repeat(5,1fr);gap:12px;margin-top:26px}
.hp div{background:var(--card);border:2px solid var(--line);border-radius:16px;padding:12px 8px;display:flex;flex-direction:column;align-items:center;gap:8px}
.hp b{font-size:28px;font-weight:800}.hp .pill{font-size:20px;padding:6px 12px}.hp small{font-size:18px;color:var(--mute)}
.src{font-size:21px;color:var(--mute);margin-top:28px;line-height:1.35}
.kv{margin-top:34px;display:flex;flex-direction:column;gap:20px}
.kv div{background:var(--card);border:2px solid var(--line);border-radius:22px;padding:22px 30px}
.kv b{display:block;font-size:26px;letter-spacing:.06em;text-transform:uppercase;color:var(--t);margin-bottom:6px;font-weight:700}
.kv span{font-size:34px;line-height:1.25}
.big{font-size:150px;font-weight:800;color:var(--t);line-height:1}
.lista{display:flex;flex-direction:column;gap:14px;margin-top:26px}
.li{display:flex;gap:20px;align-items:center;justify-content:space-between;background:var(--card);border:2px solid var(--line);border-radius:18px;padding:16px 24px}
.li small{display:block;font-size:22px;color:var(--mute);font-weight:700}
.li span.t{font-size:27px;line-height:1.2;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.li .pill{font-size:24px;padding:6px 18px}
`;
const GLIFOS = {
  lei: '<path d="M7 3h8l4 4v14H7z M15 3v4h4 M10 12h6 M10 16h6"/>',
  resumo: '<path d="M4 6h16v14H4z M4 10h16 M8 3v5 M16 3v5"/>',
  destaque: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>',
  explica: '<path d="M12 3a9 9 0 100 18 9 9 0 000-18z M12 11v6 M12 7.5v.5"/>',
};
export const SERIES = { lei: 'Lei', resumo: 'Resumo', destaque: 'Destaque', explica: 'Explica' };
const etiqueta = (serie, texto) => `<div class="tag"><svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${GLIFOS[serie]}</svg><span>${esc(texto)}</span></div>`;
// Destaques por critério objetivo e fixo (não editorial): Orçamento do Estado, revisões constitucionais, referendos.
const DESTAQUES = [
  { re: /or[çc]amento do estado/i, tipos: ['Proposta de Lei'], nome: (i) => { const a = String(i.titulo).match(/20\d\d/); return `Orçamento do Estado${a ? ` ${a[0]}` : ''}`; } },
  { re: /revis[ãa]o constitucional/i, tipos: ['Projeto de Revisão Constitucional', 'Projeto de Lei'], nome: () => 'Revisão constitucional' },
  { re: /referendo/i, tipos: ['Proposta de Lei', 'Projeto de Lei', 'Projeto de Resolução'], nome: () => 'Referendo' },
];
export const destaqueDe = (i) => { const d = DESTAQUES.find((x) => x.tipos.includes(i.tipo) && x.re.test(i.titulo)); return d ? d.nome(i) : null; };
const rodape = (n, total) => `<div class="foot"><div class="h">${simbolo(48)}<span>${HANDLE}</span></div><div class="dots">${Array.from({ length: total }, (_, k) => `<i class="${k + 1 === n ? 'on' : ''}"></i>`).join('')}</div></div>`;
const pagina = (corpo, tema) => `<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><style>${CSS}${tema === 'escuro' ? DARK_CSS : ''}</style></head><body>${corpo}</body></html>`;

// ---------- hemiciclo ----------
const detPartido = (p) => {
  if (!p.dividido) return { cls: POS[p.posicoes[0].posicao][1], t: POS[p.posicoes[0].posicao][0], sub: '' };
  const resto = p.posicoes.filter((x) => !x.n_deputados);
  if (resto.length === 1) { const outros = p.posicoes.filter((x) => x.n_deputados).map((x) => `${x.n_deputados} ${POS[x.posicao][0].toLowerCase()}`).join(', '); return { cls: POS[resto[0].posicao][1], t: POS[resto[0].posicao][0], sub: outros }; }
  return { cls: 'pd', t: 'Dividido', sub: p.posicoes.map((x) => `${x.n_deputados || '?'} ${POS[x.posicao][0].toLowerCase()}`).join(', ') };
};
const nomePos = (p) => { const d = detPartido(p); return `${p.partido}: ${d.t.toLowerCase()}${d.sub ? ` (${d.sub})` : ''}`; };

function hemiciclo(partidos) {
  const cols = [];
  for (const hp of ORDEM_PARTIDOS) {
    const n = COMP.lugares[hp]; const p = partidos.find((x) => x.partido === hp);
    let c = [];
    if (!p) c = Array(n).fill('nd');
    else if (!p.dividido) c = Array(n).fill(p.posicoes[0].posicao);
    else {
      for (const x of p.posicoes) if (x.n_deputados) c.push(...Array(x.n_deputados).fill(x.posicao));
      const resto = p.posicoes.filter((x) => !x.n_deputados);
      while (c.length < n) c.push(resto.length === 1 ? resto[0].posicao : 'nd');
      c = c.slice(0, n);
    }
    cols.push(...c);
  }
  const total = cols.length; const cx = 456, cy = 462, linhas = 8, r0 = 190, r1 = 440; const seats = [];
  const raios = Array.from({ length: linhas }, (_, i) => r0 + (r1 - r0) * i / (linhas - 1));
  const soma = raios.reduce((a, b) => a + b, 0); let resto = total;
  raios.forEach((r, i) => { const n = i === linhas - 1 ? resto : Math.round(total * r / soma); resto -= n; for (let k = 0; k < n; k++) seats.push({ th: Math.PI - Math.PI * (k + 0.5) / n, r }); });
  seats.sort((a, b) => b.th - a.th || a.r - b.r);
  const pontos = seats.map((s, i) => `<circle cx="${(cx + s.r * Math.cos(s.th)).toFixed(1)}" cy="${(cy - s.r * Math.sin(s.th)).toFixed(1)}" r="13" fill="${COR_TEMAS[TEMA][cols[i]]}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="912" height="490" viewBox="0 0 912 490">${pontos}</svg>`;
}

const autoria = (i) => i.autor_tipo === 'GOVERNO' ? 'Governo' : (i.autor_tipo === 'GP' && i.gps?.length ? `Grupo parlamentar ${i.gps.join(', ')}` : '');

const autoriaCurta = (i) => i.autor_tipo === 'GOVERNO' ? 'Governo' : (i.gps?.join(', ') || '');
// ---------- carrossel de uma lei ----------
export function carrosselLei(i, { consultadoEm, tema: temaForcado }) {
  const tema = temaForcado ?? (destaqueDe(i) ? 'escuro' : 'claro'); // lei = claro; destaque = escuro
  TEMA = tema;
  const v = i.votacao; const semEstado = semCartaoEstado(i); const N = semEstado ? 2 : 3;
  for (const p of v.partidos) if (!(p.partido in COMP.lugares)) throw new Error(`partido sem lugares na composição: ${p.partido}`);
  const partidos = ordenarPartidos(v.partidos, (p) => p.partido);
  const resultado = String(v.resultado).toLowerCase();
  const cor = resultado.startsWith('aprov') ? 'var(--t)' : resultado.startsWith('rejeit') ? 'var(--a)' : '#5b6370';
  const aut = autoria(i); const dest = destaqueDe(i);
  const slides = [
    `${dest ? '<div class="moldura"></div>' : ''}<div class="pad" style="align-items:flex-start">${dest ? etiqueta('destaque', `Destaque · ${rotuloIni(i)}`) : etiqueta('lei', `${i.tipo}${aut ? ` · ${autoriaCurta(i)}` : ''}`)}${dest ? `<div class="dest-nome">${esc(dest)}</div>` : ''}<div class="res" style="background:${cor}">${esc(v.resultado)} · ${esc(v.fase)}</div><div class="tt"${dest ? ' style="font-size:46px"' : ''}>${esc(i.titulo)}</div><div class="meta">Votação em ${esc(dataPt(v.data))}, na Assembleia da República.${aut ? `<br>Iniciativa: ${esc(aut)}.` : ''}</div></div>${rodape(1, N)}`,
    `<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Votação no hemiciclo</div><div style="margin-top:20px">${hemiciclo(partidos)}</div>
       <div class="hp">${partidos.map((p) => { const d = detPartido(p); return `<div><b>${esc(p.partido)}</b><span class="pill ${d.cls}">${d.t}</span>${d.sub ? `<small>${esc(d.sub)}</small>` : ''}</div>`; }).join('')}</div>
       <div class="src" style="margin-top:auto">${v.parse_estado === 'inferido_unanime' ? 'Votação unânime (inferida dos dados oficiais). ' : ''}Cada ponto é um lugar (230), colorido pela posição do grupo; ausências não são identificadas. Ordem dos grupos por convenção. Fonte: Assembleia da República.</div></div>${rodape(2, N)}`,
  ];
  if (!semEstado) slides.push(`<div class="pad" style="justify-content:flex-start;padding-top:110px"><div class="kicker">Em que ponto está</div><div class="kv">
       <div><b>Estado</b><span>${esc(MARCOS[i.marco] || i.marco || '')}${i.decisao ? ` · ${esc(i.decisao)}` : ''}</span></div>
       ${i.fase_atual ? `<div><b>Fase atual</b><span>${esc(i.fase_atual)}${i.data_ultima_fase ? `, ${esc(dataPt(i.data_ultima_fase))}` : ''}</span></div>` : ''}
       ${i.comissao ? `<div><b>Comissão competente</b><span>${esc(i.comissao.nome)}</span></div>` : ''}</div>
       <div class="src">Informação da Assembleia da República (dados abertos), obtida a ${esc(dataPt(consultadoEm))}. O Pulso Aberto não tem ligação oficial à Assembleia da República.</div><div style="margin-top:40px">${institucional()}</div></div>${rodape(3, N)}`);
  const legenda = `${i.titulo}

${dest ? `Destaque: ${dest}.\n\n` : ''}${rotuloIni(i)}. Resultado da ${v.fase.toLowerCase()}: ${resultado}, na Assembleia da República, em ${dataPt(v.data)}.

Votação no hemiciclo e por partido no cartão 2, pela mesma ordem de sempre (convenção do Pulso Aberto, da esquerda para a direita).${semEstado ? '' : ' Estado e fase atual no cartão 3.'}${LINK_NA_BIO ? '\nMais detalhe da proposta no site: link na bio.' : ''}

Fonte: Assembleia da República (dados abertos). O Pulso Aberto não tem ligação oficial à Assembleia da República. Se vires um erro, escreve-nos: ${CONTACTO}

#assembleiadarepublica #transparencia #politica #portugal
`;
  const alt = [
    `${rotuloIni(i)}. Resultado da ${v.fase.toLowerCase()} de ${dataPt(v.data)}: ${resultado}. Título: ${i.titulo}.${aut ? ` Iniciativa: ${aut}.` : ''}`,
    `Hemiciclo de 230 lugares, da esquerda para a direita, cada ponto colorido pela posição do grupo parlamentar. Votação por partido, pela ordem do hemiciclo: ${partidos.map(nomePos).join('; ')}.`,
    `Estado: ${MARCOS[i.marco] || i.marco || ''}${i.decisao ? `, ${i.decisao}` : ''}.${i.fase_atual ? ` Fase atual: ${i.fase_atual}${i.data_ultima_fase ? `, ${dataPt(i.data_ultima_fase)}` : ''}.` : ''}${i.comissao ? ` Comissão competente: ${i.comissao.nome}.` : ''} Fonte: Assembleia da República.`,
  ].slice(0, N);
  return { slides, nomes: ['01-estado', '02-hemiciclo', '03-em-que-ponto-esta'].slice(0, N), legenda, alt, slug: `${v.data}-${i.id}`, tema, meta: { tipo: 'lei', serie: dest ? 'destaque' : 'lei', destaque: dest, tema, ini_id: String(i.id), rotulo: rotuloIni(i), votacao: v.data } };
}

// ---------- resumo semanal ----------
const ap = (n) => `${n} ${n === 1 ? 'aprovada' : 'aprovadas'}`;
const rj = (n) => `${n} ${n === 1 ? 'rejeitada' : 'rejeitadas'}`;
const iniN = (n) => (n === 1 ? '1 iniciativa' : `${n} iniciativas`);
const eLei = (i) => ['Proposta de Lei', 'Projeto de Lei'].includes(i.tipo);
export function carrosselResumo(semana, { consultadoEm, tema = 'escuro' }) {
  TEMA = tema;
  const todas = semana.itens; const leis = todas.filter(eLei).sort((a, b) => a.decisao_data.localeCompare(b.decisao_data) || Number(a.numero) - Number(b.numero));
  const outras = todas.filter((i) => !eLei(i));
  const cont = (l) => ({ a: l.filter((i) => i.decisao === 'aprovada').length, r: l.filter((i) => i.decisao === 'rejeitada').length });
  const cT = cont(todas), cL = cont(leis), cO = cont(outras);
  const [, m1, d1] = semana.inicio.split('-').map(Number); const [, m2, d2] = semana.fim.split('-').map(Number);
  const periodo = m1 === m2 ? `${d1} a ${d2} de ${MESES[m2 - 1]}` : `${diaMes(semana.inicio)} a ${diaMes(semana.fim)}`;
  // Registo completo da semana: até 6 leis por slide e no máx. 2 slides de leis (carrossel ≤ 10); o que passar disso fica no site.
  const POR_SLIDE = 6, MAX = POR_SLIDE * 2; const mostradas = leis.slice(0, MAX); const comPost = semana.comPost ?? new Set();
  const grupos = []; for (let k = 0; k < mostradas.length; k += POR_SLIDE) grupos.push(mostradas.slice(k, k + POR_SLIDE));
  if (!grupos.length) grupos.push([]);
  const total = 1 + grupos.length + 1;
  const linha = (i) => `<div class="li"><div><small>${esc(rotuloIni(i))}${comPost.has(String(i.id)) ? ' · com post próprio' : ''}</small><span class="t">${esc(i.titulo)}</span></div><span class="pill ${i.decisao === 'aprovada' ? 'pf' : 'pc'}">${i.decisao === 'aprovada' ? 'Aprovada' : 'Rejeitada'}</span></div>`;
  const slidesLeis = grupos.map((g, k) => `<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Leis decididas · ${ap(cL.a)}, ${rj(cL.r)}${grupos.length > 1 ? ` (${k + 1}/${grupos.length})` : ''}</div>
       ${g.length ? `<div class="lista">${g.map(linha).join('')}</div>` : '<div class="meta">Nesta semana não foram decididas leis.</div>'}
       ${k === grupos.length - 1 && leis.length > MAX ? `<div class="src">E mais ${leis.length - MAX} no site.</div>` : ''}</div>${rodape(2 + k, total)}`);
  const slides = [
    `<div class="pad" style="align-items:flex-start">${etiqueta('resumo', `Resumo da semana · ${periodo}`)}<div class="tt">O que a Assembleia da República decidiu esta semana</div>
       <div style="margin-top:60px"><span class="big">${todas.length}</span><span style="font-size:40px;color:var(--mute);margin-left:20px">${todas.length === 1 ? 'iniciativa decidida' : 'iniciativas decididas'}</span></div>
       <div style="display:flex;gap:14px;margin-top:34px"><span class="pill pf" style="font-size:34px">${ap(cT.a)}</span><span class="pill pc" style="font-size:34px">${rj(cT.r)}</span></div></div>${rodape(1, total)}`,
    ...slidesLeis,
    `<div class="pad" style="justify-content:flex-start;padding-top:110px"><div class="kicker">Resoluções e outras iniciativas</div><div class="kv">
       <div><b>Decididas</b><span>${outras.length} (${ap(cO.a)}, ${rj(cO.r)})</span></div></div>
       <div class="src">Contagem de iniciativas com decisão registada na semana, com base nos dados abertos da Assembleia da República obtidos a ${esc(dataPt(consultadoEm))}. O Pulso Aberto não tem ligação oficial à Assembleia da República.</div><div style="margin-top:40px">${institucional()}</div></div>${rodape(total, total)}`,
  ];
  const legenda = `Resumo da semana (${periodo}): a Assembleia da República decidiu ${iniN(todas.length)}: ${ap(cT.a)} e ${rj(cT.r)}. Leis: ${ap(cL.a)} e ${rj(cL.r)}. Resoluções e outras: ${ap(cO.a)} e ${rj(cO.r)}.

Fonte: Assembleia da República (dados abertos). O Pulso Aberto não tem ligação oficial à Assembleia da República. Se vires um erro, escreve-nos: ${CONTACTO}

#assembleiadarepublica #transparencia #politica #portugal
`;
  const alt = [
    `Resumo da semana, ${periodo}: a Assembleia da República decidiu ${iniN(todas.length)}: ${ap(cT.a)} e ${rj(cT.r)}.`,
    ...grupos.map((g, k) => g.length ? `Leis decididas${grupos.length > 1 ? ` (${k + 1} de ${grupos.length})` : ''}: ${g.map((i) => `${rotuloIni(i)}, ${i.decisao}${comPost.has(String(i.id)) ? ' (com post próprio)' : ''}`).join('; ')}${k === grupos.length - 1 && leis.length > MAX ? `; e mais ${leis.length - MAX} no site` : ''}.` : 'Nesta semana não foram decididas leis.'),
    `Resoluções e outras iniciativas decididas: ${outras.length}, ${ap(cO.a)} e ${rj(cO.r)}. Fonte: Assembleia da República.`,
  ];
  return { slides, nomes: ['01-resumo', ...grupos.map((_, k) => `0${2 + k}-leis`), `0${total}-resolucoes`], legenda, alt, slug: `${semana.fim}-resumo-semanal`, tema, meta: { tipo: 'resumo', serie: 'resumo', tema, semana: [semana.inicio, semana.fim], total: todas.length } };
}

// ---------- "vai a votos" (agenda da AR; informa, não opina) ----------
const POR_CARTAO = 5, MAX_CARTOES_LISTA = 2;
export function carrosselVaiAVotos(v, { consultadoEm, tema = 'claro' }) {
  TEMA = tema;
  const leis = v.leis; const mostradas = leis.slice(0, POR_CARTAO * MAX_CARTOES_LISTA); const resto = leis.length - mostradas.length;
  const grupos = []; for (let k = 0; k < mostradas.length; k += POR_CARTAO) grupos.push(mostradas.slice(k, k + POR_CARTAO));
  const total = 1 + grupos.length + 1; const quando = diaPt(v.dia);
  const nLeis = leis.length === 1 ? '1 lei' : `${leis.length} leis`;
  const slides = [
    `<div class="pad" style="align-items:flex-start">${etiqueta('resumo', `Vai a votos · ${diaMes(v.dia)}`)}<div class="tt">A Assembleia da República tem votações agendadas para ${esc(quando)}</div>
       <div style="margin-top:60px"><span class="big">${leis.length}</span><span style="font-size:40px;color:var(--mute);margin-left:20px">${leis.length === 1 ? 'lei na ordem do dia da semana' : 'leis na ordem do dia da semana'}</span></div>
       <div class="meta">Propostas e projetos de lei em debate no Plenário até esse dia.${v.resolucoes ? ` Há ainda ${v.resolucoes} ${v.resolucoes === 1 ? 'projeto de resolução' : 'projetos de resolução'}, que não listamos.` : ''}</div></div>${rodape(1, total)}`,
    ...grupos.map((g, k) => `<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Leis na ordem do dia · ${k + 1} de ${grupos.length}</div>
       <div class="lista">${g.map((i) => `<div class="li"><div><small>${esc(rotuloIni(i))}</small><span class="t">${esc(i.titulo)}</span></div><span class="pill pd">${esc(autoriaCurta(i) || '—')}</span></div>`).join('')}</div>
       ${k === grupos.length - 1 && resto > 0 ? `<div class="src">E mais ${resto} no site.</div>` : ''}</div>${rodape(2 + k, total)}`),
    `<div class="pad" style="justify-content:flex-start;padding-top:110px"><div class="kicker">Para ler com cuidado</div><div class="kv">
       <div><b>Isto é a agenda</b><span>Não é um resultado. A ordem das votações e eventuais adiamentos são decididos pela Assembleia da República.</span></div>
       <div><b>Depois da votação</b><span>O resultado e o voto de cada partido ficam no site, com a mesma ordem de sempre.</span></div></div>
       <div class="src">Fonte: Agenda Parlamentar da Assembleia da República, obtida a ${esc(dataPt(consultadoEm))}. O Pulso Aberto não tem ligação oficial à Assembleia da República.</div><div style="margin-top:36px">${institucional()}</div></div>${rodape(total, total)}`,
  ];
  const nomes = ['01-capa', ...grupos.map((_, k) => `0${2 + k}-leis`), `0${total}-leitura`];
  const legenda = `${primeiraLinha(v.dia)}

A agenda da Assembleia da República marca votações para ${quando}. Na ordem do dia do Plenário desta semana há ${nLeis}${v.resolucoes ? ` e ${v.resolucoes} ${v.resolucoes === 1 ? 'projeto de resolução' : 'projetos de resolução'}` : ''}. ${grupos.length === 1 ? 'O cartão 2 lista' : `Os cartões 2 a ${1 + grupos.length} listam`} as leis, pela ordem da agenda.

Isto é a agenda, não um resultado: a ordem das votações e eventuais adiamentos dependem da Assembleia da República. Depois da votação, o resultado e o voto de cada partido ficam no site.${LINK_NA_BIO ? '\nMais detalhe das propostas no site: link na bio.' : ''}

Fonte: Agenda Parlamentar da Assembleia da República. O Pulso Aberto não tem ligação oficial à Assembleia da República. Se vires um erro, escreve-nos: ${CONTACTO}

#assembleiadarepublica #transparencia #politica #portugal
`;
  const alt = [
    `Vai a votos: a Assembleia da República tem votações agendadas para ${quando}. Há ${nLeis} na ordem do dia do Plenário da semana.`,
    ...grupos.map((g, k) => `Leis na ordem do dia, parte ${k + 1} de ${grupos.length}: ${g.map((i) => `${rotuloIni(i)}, ${i.titulo}`).join('; ')}.${k === grupos.length - 1 && resto > 0 ? ` E mais ${resto} no site.` : ''}`),
    'Isto é a agenda e não um resultado: a ordem das votações e os adiamentos são decididos pela Assembleia da República. Fonte: Agenda Parlamentar da Assembleia da República.',
  ];
  return { slides, nomes, legenda, alt, slug: `${v.dia}-vai-a-votos`, tema, meta: { tipo: 'vaivotos', serie: 'agenda', tema, dia_votacoes: v.dia, leis: leis.map((i) => String(i.id)), resolucoes: v.resolucoes } };
}

// ---------- resumo mensal de estatísticas (série Explica, escuro) ----------
const SITE_NOTA = (t) => `<div style="font-size:24px;line-height:1.3;color:var(--muted,var(--ink));margin-top:22px;opacity:.85">${t}</div>`;
const NOTA_SITE = 'Todas as propostas, em detalhe, em pulsoaberto.pt';
const MENSAL_CSS = `<style>.li .t b{font-weight:800}.row{display:flex;align-items:center;gap:16px;margin-top:14px}.row b{width:110px;font-size:28px;font-weight:800}.stack{display:flex;height:44px;flex:1;border-radius:8px;overflow:hidden}.stack div{display:flex;align-items:center;justify-content:center;color:#fff;font-size:22px;font-weight:800}.seat{font-size:22px;color:var(--mute);margin-left:auto;white-space:nowrap}
table.m{border-collapse:separate;border-spacing:4px;margin-top:20px}table.m td,table.m th{width:80px;height:62px;text-align:center;font-size:25px;border-radius:8px}table.m th{font-weight:800;font-size:19px;background:none}table.m td.d{background:var(--card)}.leg{display:flex;gap:20px;font-size:24px;margin-top:6px}.leg span::before{content:"";display:inline-block;width:18px;height:18px;border-radius:4px;margin-right:8px;vertical-align:-2px}.l1::before{background:#1b8c99}.l2::before{background:#6b7280}.l3::before{background:#c8622a}</style>`;
export function carrosselMensal(est, { consultadoEm, tema = 'escuro' }) {
  TEMA = tema; const ORD = ORDEM_PARTIDOS; const lista = est.lista ?? [];
  const nomeMes = `${MESES[est.mes - 1]} de ${est.ano}`;
  const mostrar = est.votacoes >= N_MIN_BLOCO;
  const entr = est.entradas?.total ? est.entradas : null; const comEntradas = !mostrar && !!entr;
  const nCards = mostrar ? 5 : (comEntradas ? 4 : 3);
  const dadosAte = dataPt(est.dadosAte && est.dadosAte < est.fim ? est.dadosAte : est.fim);
  const src = `Dados até ${esc(dadosAte)}, obtidos a ${esc(dataPt(consultadoEm))}. Fonte: Assembleia da República (dados abertos).`;
  const slides = [
    `<div class="pad" style="align-items:flex-start">${etiqueta('explica', `Resumo do mês · ${nomeMes}`)}<div class="tt">O que a Assembleia da República decidiu em ${esc(MESES[est.mes - 1])}</div>
      <div style="margin-top:60px"><span class="big">${est.totalDecisoes}</span><span style="font-size:40px;color:var(--mute);margin-left:20px">${est.totalDecisoes === 1 ? 'iniciativa decidida' : 'iniciativas decididas'}</span></div>
      <div class="meta">${est.votacoes} ${est.votacoes === 1 ? 'votação final' : 'votações finais'} com voto por partido registado. ${src}</div></div>${rodape(1, nCards)}`,
    `<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Decisões do mês, por tipo</div>
      <div class="lista">${est.decisoes.map((d) => `<div class="li"><div><span class="t">${esc(d.tipo)}</span></div><div style="display:flex;gap:10px"><span class="pill pf">${ap(d.aprovadas)}</span><span class="pill pc">${rj(d.rejeitadas)}</span></div></div>`).join('')}</div>
      ${lista.length ? `<div class="kicker" style="margin-top:34px;margin-bottom:0">Quais foram</div><div class="lista" style="margin-top:14px">${lista.slice(0, 5).map((i) => `<div class="li"><div><small>${esc(rotuloIni(i))}${autoria(i) ? ` · ${esc(autoria(i))}` : ''}</small><span class="t">${esc(i.titulo)}</span></div><span class="pill ${i.decisao === 'aprovada' ? 'pf' : 'pc'}">${i.decisao === 'aprovada' ? 'Aprovada' : 'Rejeitada'}</span></div>`).join('')}</div>${lista.length > 5 ? `<div class="src" style="margin-top:12px">E mais ${lista.length - 5} no site.</div>` : ''}` : ''}
      ${SITE_NOTA(NOTA_SITE)}
      <div class="src" style="margin-top:auto">Iniciativas com decisão final registada entre ${esc(dataPt(est.inicio))} e ${esc(dadosAte)} (data até à qual a Assembleia da República tinha dados publicados). ${src}</div></div>${rodape(2, nCards)}`,
  ];
  const nomes = ['01-capa', '02-decisoes'];
  if (mostrar) {
    const seg = (c, k, cl) => { const p = c[k] / c.n * 100; return `<div style="width:${p}%;background:${cl}">${p >= 9 ? Math.round(p) + '%' : ''}</div>`; };
    slides.push(`${MENSAL_CSS}<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Como votaram</div><div class="tt" style="font-size:52px">Posição de cada grupo nas votações finais do mês</div>
      <div class="leg"><span class="l1">A favor</span><span class="l2">Abstenção</span><span class="l3">Contra</span></div>
      <div>${ORD.map((g) => { const c = est.porPartido[g]; return c.n ? `<div class="row"><b>${g}</b><div class="stack">${seg(c, 'favor', '#1b8c99')}${seg(c, 'abstencao', '#6b7280')}${seg(c, 'contra', '#c8622a')}</div><span class="seat">${c.n} votações</span></div>` : `<div class="row"><b>${g}</b><span class="seat" style="margin-left:0">sem votações com posição única</span></div>`; }).join('')}</div>
      <div class="src" style="margin-top:auto">Votações finais do mês (${est.votacoes}); contam-se as votações em que o grupo votou de forma única (votos divididos ficam de fora). Não indica quem "ganha": há iniciativas do Governo e da oposição. ${src}</div></div>${rodape(3, nCards)}`);
    nomes.push('03-como-votaram');
    const shade = (v) => { const t = Math.max(0, Math.min(1, v / 100)); const m = (a, b) => Math.round(a + (b - a) * t); return `rgb(${m(29, 27)},${m(39, 140)},${m(51, 153)})`; };
    const cel = (a, b) => { const x = est.coincidencia[`${a}|${b}`]; return x && x.n >= N_MIN_PAR ? `<td style="background:${shade(x.pct)};color:#fff">${x.pct}</td>` : '<td class="d" style="color:var(--mute)">–</td>'; };
    slides.push(`${MENSAL_CSS}<div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">Quando votaram da mesma forma</div><div class="tt" style="font-size:52px">Coincidência de voto no mês</div>
      <table class="m"><tr><th></th>${ORD.map((g) => `<th>${g}</th>`).join('')}</tr>${ORD.map((r) => `<tr><th style="text-align:right">${r}</th>${ORD.map((c) => (r === c ? '<td class="d"></td>' : cel(r, c))).join('')}</tr>`).join('')}</table>
      <div class="src" style="margin-top:auto">Percentagem das votações finais do mês em que os dois grupos tiveram a mesma posição. "–" = menos de ${N_MIN_PAR} votações em comum. Mostra coincidência, não aliança nem influência. ${src}</div></div>${rodape(4, nCards)}`);
    nomes.push('04-coincidencia');
  }
  if (comEntradas) {
    const mapa = Object.fromEntries(entr.autores.map((a) => [a.autor, a.n])); const lug = COMP.lugares;
    const maxN = Math.max(...ORD.map((g) => mapa[g] ?? 0), 1);
    const outros = entr.autores.filter((a) => !ORD.includes(a.autor)).reduce((s, a) => s + a.n, 0);
    slides.push(`${MENSAL_CSS}<style>.bar{height:44px;background:var(--t);border-radius:8px}.val{font-size:28px;font-weight:700}</style><div class="pad" style="justify-content:flex-start;padding-top:96px"><div class="kicker">O que entrou</div><div class="tt" style="font-size:52px">${entr.total} iniciativas entregues em ${esc(MESES[est.mes - 1])}</div>
      <div style="margin-top:12px">${ORD.map((g) => `<div class="row"><b>${g}</b><div class="bar" style="width:${Math.round((mapa[g] ?? 0) / maxN * 520)}px"></div><span class="val">${mapa[g] ?? 0}</span><span class="seat">${lug[g]} ${lug[g] === 1 ? 'lugar' : 'lugares'}</span></div>`).join('')}</div>
      ${SITE_NOTA(NOTA_SITE)}
      <div class="src" style="margin-top:auto">Iniciativas dos grupos parlamentares (projetos de lei, resolução e outros), também em coautoria; ${outros} de outros autores (Governo, parlamentares sem grupo e outros) ficam de fora desta contagem. Os grupos têm tamanhos muito diferentes, por isso os lugares estão ao lado. ${src}</div></div>${rodape(3, nCards)}`);
    nomes.push('03-o-que-entrou');
  }
  slides.push(`<div class="pad" style="justify-content:flex-start;padding-top:110px"><div class="kicker">Para ler com cuidado</div><div class="kv">
      <div><b>Não mede</b><span>A qualidade ou o impacto das propostas, o trabalho fora do plenário, a negociação entre partidos ou o tamanho de cada grupo.</span></div>
      <div><b>Um mês é pouco</b><span>Poucas votações podem dar resultados que mudam muito de mês para mês. Série completa no site.</span></div></div>
      <div class="src">Mesmos critérios para todos os partidos, mesma ordem, sem rankings. O Pulso Aberto não tem ligação oficial à Assembleia da República. ${src}</div><div style="margin-top:36px">${institucional()}</div></div>${rodape(nCards, nCards)}`);
  nomes.push(mostrar ? '05-leitura' : (comEntradas ? '04-leitura' : '03-leitura'));
  const legenda = `Resumo de ${nomeMes}: a Assembleia da República decidiu ${iniN(est.totalDecisoes)}, com ${est.votacoes} ${est.votacoes === 1 ? 'votação final' : 'votações finais'} com voto por partido registado.
${mostrar ? '\nNos cartões: decisões por tipo, como votou cada grupo e quando coincidiram, sempre pela mesma ordem do hemiciclo (convenção do Pulso Aberto) e sem rankings.' : `\nEste mês houve poucas votações finais para comparar partidos com rigor, por isso mostramos as decisões${comEntradas ? ` e o que entrou (${entr.total} iniciativas, por grupo parlamentar, pela ordem do hemiciclo e sem rankings)` : ''}.`}${LINK_NA_BIO ? '\nTabelas e como são calculadas: link na bio.' : ''}

Dados até ${dadosAte}. Fonte: Assembleia da República (dados abertos). O Pulso Aberto não tem ligação oficial à Assembleia da República. Se vires um erro, escreve-nos: ${CONTACTO}

#assembleiadarepublica #transparencia #politica #portugal
`;
  const alt = [
    `Resumo de ${nomeMes}: a Assembleia da República decidiu ${iniN(est.totalDecisoes)}; ${est.votacoes} ${est.votacoes === 1 ? 'votação final' : 'votações finais'} com voto por partido.`,
    `Decisões do mês por tipo: ${est.decisoes.map((d) => `${d.tipo}, ${ap(d.aprovadas)} e ${rj(d.rejeitadas)}`).join('; ')}.`,
  ];
  if (mostrar) {
    alt.push(`Posição de cada grupo, pela ordem do hemiciclo, nas votações finais do mês: ${ORD.map((g) => { const c = est.porPartido[g]; return c.n ? `${g}: ${Math.round(c.favor / c.n * 100)}% a favor, ${Math.round(c.abstencao / c.n * 100)}% abstenção, ${Math.round(c.contra / c.n * 100)}% contra (${c.n} votações)` : `${g}: sem votações com posição única`; }).join('; ')}.`);
    alt.push('Tabela de coincidência de voto entre os dez grupos parlamentares no mês, em percentagem; células com menos de 10 votações em comum aparecem como traço.');
  }
  if (comEntradas) alt.push(`Iniciativas entregues no mês por grupo parlamentar, pela ordem do hemiciclo: ${ORD.map((g) => `${g} ${(entr.autores.find((a) => a.autor === g)?.n) ?? 0}`).join(', ')}. Total de iniciativas entregues: ${entr.total}.`);
  alt.push('O que estes números não medem; um mês é uma amostra pequena. Fonte: Assembleia da República.');
  return { slides, nomes, legenda, alt, slug: `${est.fim}-resumo-mensal`, tema, meta: { tipo: 'mensal', serie: 'explica', tema, mes: `${est.ano}-${String(est.mes).padStart(2, '0')}`, total: est.totalDecisoes, votacoes: est.votacoes } };
}

/** Renderiza para <pasta>/NN-*.jpg + legenda.txt + alt.json + meta.json. */
export async function escrever(pacote, pasta) {
  const { chromium } = await import('playwright');
  mkdirSync(pasta, { recursive: true });
  const browser = await chromium.launch();
  try {
    const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
    for (let k = 0; k < pacote.slides.length; k++) {
      await page.setContent(pagina(pacote.slides[k], pacote.tema), { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(pasta, `${pacote.nomes[k]}.jpg`), type: 'jpeg', quality: 93 });
    }
  } finally { await browser.close(); }
  writeFileSync(path.join(pasta, 'legenda.txt'), pacote.legenda);
  writeFileSync(path.join(pasta, 'alt.json'), JSON.stringify(pacote.alt, null, 2));
  writeFileSync(path.join(pasta, 'meta.json'), JSON.stringify(pacote.meta, null, 2));
  return pasta;
}
