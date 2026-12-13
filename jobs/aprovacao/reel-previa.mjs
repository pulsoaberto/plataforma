// Uso: node reel-previa.mjs <pasta do pacote do Reel>. Regista o Reel no Worker (exige OK) e envia o vídeo para o Telegram (uma só vez; REENVIAR=true repete).
import path from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config, worker, enviarPreviaReel } from './src/cliente.mjs';

const cfg = config(path.dirname(fileURLToPath(import.meta.url)));
const pacote = process.argv[2];
if (!pacote) { console.error('uso: reel-previa.mjs <pacote>'); process.exit(2); }
if (!cfg.ativo) { console.error('aprovacao inativa (config.json): sem Telegram não há aprovação de Reels'); process.exit(1); }
const slug = path.basename(pacote);
// Reel derivado de um post já aprovado (origem.json): sai sozinho após antecedência+tolerância, salvo Cancelar/Comentar. Qualquer outro Reel exige OK.
const origem = path.join(pacote, 'origem.json');
const automatico = existsSync(origem) && JSON.parse(readFileSync(origem, 'utf8')).post_aprovado === true;
const horaPrevista = new Date(Date.now() + (automatico ? cfg.antecedencia_h * 3600000 : 0));
const publicaApos = new Date(horaPrevista.getTime() + cfg.tolerancia_min * 60000);
const reg = await worker(cfg, 'POST', '/api/registar', { slug, tipo: 'reel', hora_prevista: horaPrevista.toISOString(), exigir_ok: !automatico });
if (reg.existe && process.env.REENVIAR !== 'true') { console.log(`prévia de ${slug} já enviada (estado: ${reg.estado}); não repete`); process.exit(0); }
if (reg.existe) await worker(cfg, 'POST', '/api/reabrir', { slug });
await enviarPreviaReel(pacote, cfg, { automatico, publicaApos });
console.log(`prévia do Reel enviada: ${slug}`);
