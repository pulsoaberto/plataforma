// Seleção e geração automática de Reels a partir de carrosséis já publicados (mesmo conteúdo verificado, em vídeo vertical).
// Nunca publica: só cria o pacote (assets/reels/<slug>/reel.mp4 + legenda.txt); a publicação exige OK no Telegram (instagram-reel-publicar).
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const FONTE_HOOK = fileURLToPath(new URL('../instagram/assets/fonts/Inter-ExtraBold.otf', import.meta.url));

export const REGRAS = { max_por_semana: 3, min_dias_entre: 2, idade_min_dias: 1, idade_max_dias: 21, seg_por_slide: 3.5, seg_capa: 3, fade: 0.5 };
const DIA = 86400000;
const dataDe = (nome) => { const m = /^(\d{4}-\d{2}-\d{2})/.exec(nome); return m ? Date.parse(m[1] + 'T12:00:00Z') : null; };

/** Escolhe o carrossel a converter. posts/reels: nomes das pastas existentes. Devolve {post} ou {motivo}. Pura e determinística. */
export function escolher({ posts, reels, agora, regras = REGRAS }) {
  // Idade conta da publicação (meta.publicado_em), não da data da pasta (data da votação):
  // backlog publicado tarde não expira para Reel só por a votação ser antiga.
  const feitos = new Set(reels.map((r) => r.replace(/^\d{4}-\d{2}-\d{2}-/, '')));
  const datasReels = reels.map(dataDe).filter(Boolean).sort((a, b) => b - a);
  if (datasReels[0] != null && agora - datasReels[0] < regras.min_dias_entre * DIA - 12 * 3600000) return { motivo: `último Reel há menos de ${regras.min_dias_entre} dias` };
  const semana = datasReels.filter((d) => agora - d < 7 * DIA).length;
  if (semana >= regras.max_por_semana) return { motivo: `já há ${semana} Reels nos últimos 7 dias` };
  const cand = posts
    .map((x) => typeof x === 'string' ? { p: x, d: dataDe(x) } : { p: x.nome, d: dataDe(x.publicado_em ?? x.nome) })
    .filter((x) => x.d != null && !feitos.has(x.p) && agora - x.d >= regras.idade_min_dias * DIA - 12 * 3600000 && agora - x.d <= regras.idade_max_dias * DIA)
    .sort((a, b) => b.d - a.d);
  if (!cand.length) return { motivo: 'sem carrossel recente por converter' };
  return { post: cand[0].p };
}

/**
 * Pergunta de abertura (consequência prática) do Reel, derivada deterministicamente da legenda/origem do
 * carrossel já publicado — nunca inventa factos novos: só reformula o resultado que a legenda já declara.
 * Tom sóbrio/institucional, igual para todos os partidos e resultados.
 */
export function hookReel(legenda, origem = '') {
  const l = legenda.toLowerCase();
  const o = origem.toLowerCase();
  // Resumo primeiro: a legenda do resumo também menciona aprovadas/rejeitadas (contagens).
  if (/resumo[- ]mensal|resumo do mês|resumo de \w+ de \d{4}/.test(o + ' ' + l)) return 'O que a Assembleia decidiu este mês?';
  if (/resumo|decidiu esta semana/.test(o) || /^resumo da semana/.test(l)) return 'O que a Assembleia decidiu esta semana?';
  const lei = /(proposta|projeto) de lei/.test(l);
  if (/resultado da votação[^.]*:\s*aprovad/.test(l)) return lei ? 'O que muda com esta lei aprovada?' : 'O que muda com esta decisão aprovada?';
  if (/resultado da votação[^.]*:\s*rejeitad/.test(l)) return 'Esta proposta foi rejeitada. Quem votou contra?';
  if (/partidos-em-numeros|partidos em números/.test(o + ' ' + l)) return 'O que mostram os números dos partidos?';
  return 'O que foi decidido na Assembleia?';
}

/** Parte o hook em 1–2 linhas equilibradas (≤30 caracteres/linha), sem cortar palavras. Pura. */
export function linhasHook(hook) {
  const palavras = hook.trim().split(/\s+/);
  if (hook.trim().length <= 30 || palavras.length < 2) return [hook.trim()];
  let melhor = null;
  for (let i = 1; i < palavras.length; i++) {
    const a = palavras.slice(0, i).join(' '), b = palavras.slice(i).join(' ');
    const custo = Math.max(a.length, b.length);
    if (!melhor || custo < melhor.custo) melhor = { linhas: [a, b], custo };
  }
  return melhor.linhas;
}

export function legendaReel(legenda, origem = '') {
  const hook = hookReel(legenda, origem);
  const corpo = legenda.trim();
  const l = corpo.startsWith(hook) ? corpo : `${hook}\n\n${corpo}`;
  const extra = 'Versão em vídeo de um carrossel já publicado no nosso feed. Detalhe no site (link na bio).';
  const partes = l.split(/\n\n/);
  const i = partes.findIndex((p) => /^#/.test(p.trim()));
  if (i > 0) partes.splice(i, 0, extra); else partes.push(extra);
  const out = partes.join('\n\n');
  if (out.length > 2200) throw new Error('legenda do Reel acima de 2200 caracteres');
  return out + '\n';
}

/** Cor de fundo do cartão (pixel do canto), para as margens do vídeo coincidirem com o tema claro/escuro. */
export function corFundo(slide) {
  const b = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', slide, '-vf', 'crop=8:8:4:4,scale=1:1', '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  if (b.length < 3) throw new Error(`não foi possível ler a cor de fundo de ${slide}`);
  return '0x' + [...b.subarray(0, 3)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Cores da faixa do hook: inverso do tema da capa (contraste máximo nos temas claro e escuro). Pura. */
export function coresHook(corFundoHex) {
  const [r, g, b] = [2, 4, 6].map((i) => parseInt(corFundoHex.slice(i, i + 2), 16));
  const luminancia = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return luminancia < 0.5 ? { fundo: '0xFFFFFF', texto: '0x0B1B24' } : { fundo: '0x0B1B24', texto: '0xFFFFFF' };
}

const escDrawtext = (s) => s.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'").replace(/,/g, '\\,').replace(/;/g, '\\;').replace(/\[/g, '\\[').replace(/\]/g, '\\]').replace(/%/g, '\\%');

/**
 * Faixa do hook no primeiro cartão, na margem superior do vídeo (cartão 1080×1350 centrado em 1080×1920:
 * margem 0–285). Faixa y=130–236: texto abaixo da UI superior do Instagram (y≈140), acima do cartão (nunca
 * cobre a capa, mesmo em capas com título alto), longe da UI inferior (legenda/ações) e a terminar acima do
 * crop central 3:4 da grelha (y≥240), para a thumbnail não mostrar a faixa cortada. Some no fade seguinte.
 */
function filtroHook(hook, corCapa) {
  if (!existsSync(FONTE_HOOK)) throw new Error(`fonte do hook em falta: ${FONTE_HOOK}`);
  const { fundo, texto } = coresHook(corCapa);
  const linhas = linhasHook(hook);
  const y0 = 130 + Math.round((106 - linhas.length * 51) / 2) + 6;
  const partes = [
    `drawbox=x=72:y=130:w=936:h=106:color=${fundo}:t=fill`,
    'drawbox=x=72:y=130:w=12:h=106:color=0x0E7C86:t=fill',
    ...linhas.map((linha, i) => `drawtext=fontfile='${escDrawtext(FONTE_HOOK)}':text='${escDrawtext(linha)}':fontsize=43:fontcolor=${texto}:x=(w-text_w)/2:y=${y0 + i * 51}`),
  ];
  return ',' + partes.join(',');
}

export function gerarVideo(slides, saida, r = REGRAS, hook = null) {
  const n = slides.length;
  if (n < 2 || n > 10) throw new Error(`número de slides inválido: ${n}`);
  const args = ['-y', '-loglevel', 'error'];
  const durs = slides.map((_, i) => (i === 0 ? r.seg_capa : r.seg_por_slide) + (i < n - 1 ? r.fade : 0));
  slides.forEach((s, i) => args.push('-loop', '1', '-t', String(durs[i]), '-framerate', '30', '-i', s));
  args.push('-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo');
  const cores = slides.map((s) => corFundo(s));
  const f = slides.map((_, i) => `[${i}:v]scale=1080:1350:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:color=${cores[i]}${i === 0 && hook ? filtroHook(hook, cores[0]) : ''},setsar=1,fps=30,format=yuv420p[v${i}]`);
  let ult = 'v0', off = 0;
  for (let i = 1; i < n; i++) {
    off += durs[i - 1] - r.fade;
    f.push(`[${ult}][v${i}]xfade=transition=fade:duration=${r.fade}:offset=${off.toFixed(2)}[x${i}]`);
    ult = `x${i}`;
  }
  const total = off + durs[n - 1];
  args.push('-filter_complex', f.join(';'), '-map', `[${ult}]`, '-map', `${n}:a`, '-t', total.toFixed(2), '-c:v', 'libx264', '-profile:v', 'high', '-crf', '23', '-preset', 'medium', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '64k', '-shortest', saida);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
  return total;
}

export function criarPacote(postDir, saidaDir) {
  const slides = readdirSync(postDir).filter((f) => /^\d{2}-.*\.jpg$/.test(f)).sort().map((f) => path.join(postDir, f));
  const leg = path.join(postDir, 'legenda.txt');
  if (!existsSync(leg)) throw new Error(`falta ${leg}`);
  // Gera numa pasta temporária e só depois move: uma falha a meio não deixa um pacote incompleto (que bloquearia o ritmo).
  const tmp = `${saidaDir}.tmp`;
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  const legenda = readFileSync(leg, 'utf8');
  const hook = hookReel(legenda, path.basename(postDir));
  try {
    var seg = gerarVideo(slides, path.join(tmp, 'reel.mp4'), REGRAS, hook);
    writeFileSync(path.join(tmp, 'legenda.txt'), legendaReel(legenda, path.basename(postDir)));
    // Derivado de um carrossel já publicado (logo já aprovado): dispensa o OK prévio, mantém prévia e Cancelar (decisão do responsável, 2026-12-11).
    writeFileSync(path.join(tmp, 'origem.json'), JSON.stringify({ post_aprovado: true, post: path.basename(postDir) }) + '\n');
    renameSync(tmp, saidaDir);
  } catch (e) { rmSync(tmp, { recursive: true, force: true }); throw e; }
  return { slides: slides.length, segundos: seg, hook };
}
