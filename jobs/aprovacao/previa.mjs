// Uso: node previa.mjs <pasta do pacote> <hora 14|19>. Regista o post no Worker e envia a pré-visualização (uma só vez por post).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, worker, enviarPrevia } from './src/cliente.mjs';
import { horaPrevista } from './src/estado.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const cfg = config(AQUI);
const [pacote, hora] = process.argv.slice(2);
if (!cfg.ativo) { console.log('aprovacao inativa (config.json): nada a enviar'); process.exit(0); }
if (!pacote || !hora) { console.error('uso: previa.mjs <pacote> <14|19>'); process.exit(2); }
const slug = path.basename(pacote), prev = horaPrevista(hora);
const reg = await worker(cfg, 'POST', '/api/registar', { slug, tipo: 'post', hora_prevista: prev.toISOString() });
if (reg.existe && process.env.REENVIAR !== 'true') { console.log(`prévia de ${slug} já enviada (estado: ${reg.estado}); não repete`); process.exit(0); }
if (reg.existe) await worker(cfg, 'POST', '/api/reabrir', { slug, tipo: 'post', hora_prevista: prev.toISOString() });
await enviarPrevia(pacote, prev, reg.existe ? '\n(Nova versão, depois do teu comentário.)' : '', cfg);
console.log(`prévia enviada: ${slug}`);
