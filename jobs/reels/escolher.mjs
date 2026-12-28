// Uso: node escolher.mjs [--dry]. Escolhe o carrossel, gera assets/reels/<hoje>-<post>/ e escreve pacote=<pasta> em $GITHUB_OUTPUT.
import { appendFileSync, existsSync, readdirSync, readFileSync } from 'node:fs';
import { escolher, criarPacote } from './src.mjs';

const agora = Date.now();
const lista = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []);
const posts = lista('assets/posts').map((nome) => {
  try { return { nome, publicado_em: JSON.parse(readFileSync(`assets/posts/${nome}/meta.json`, 'utf8')).publicado_em ?? null }; }
  catch { return { nome, publicado_em: null }; }
});
const r = escolher({ posts, reels: lista('assets/reels'), agora });
if (!r.post) { console.log('Nada a gerar:', r.motivo); process.exit(0); }
const slug = `${new Date(agora).toISOString().slice(0, 10)}-${r.post}`;
const pasta = `assets/reels/${slug}`;
console.log(`A converter assets/posts/${r.post} em ${pasta}`);
if (process.argv.includes('--dry')) process.exit(0);
const info = criarPacote(`assets/posts/${r.post}`, pasta);
console.log(`Reel gerado: ${info.slides} slides, ${info.segundos.toFixed(1)} s, hook: ${info.hook}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `pacote=${pasta}\n`);
