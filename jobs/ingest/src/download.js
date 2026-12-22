import { createWriteStream } from 'node:fs';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { UA } from './descobrir.js';

/** Descarrega um JSON grande (~110MB) em stream para ficheiro temporário.
 *  Provado 2026-12-22: res.text() aborta o socket a ~104MB; stream para disco
 *  + gzip (servidor comprime) + retry completo é resiliente. Sem Range:
 *  servidor não suporta. Rejeita truncado/HTML antes de devolver parse. */
export async function descarregarJson(url, {
  tentativas = 5, esperaMs = 10000, timeoutMs = 300000, fetchFn = fetch,
  dormir = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  let ultimo;
  for (let t = 1; t <= tentativas; t++) {
    const tmp = join(tmpdir(), `pulso-ar-${process.pid}-${t}.json`);
    try {
      const res = await fetchFn(url, {
        headers: { 'user-agent': UA, 'accept-encoding': 'gzip' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`download HTTP ${res.status}`);
      if (!res.body) throw new Error('download sem corpo');
      let bytes = 0;
      const fonte = Readable.fromWeb(res.body);
      fonte.on('data', (c) => { bytes += c.length; });
      await pipeline(fonte, createWriteStream(tmp));
      const esperado = Number(res.headers.get('content-length'));
      const codificado = res.headers.get('content-encoding');
      if (!codificado && esperado > 0 && bytes !== esperado) {
        throw new Error(`download truncado: ${bytes} de ${esperado} bytes`);
      }
      const txt = await readFile(tmp, 'utf8');
      if (txt.trimStart().startsWith('<')) throw new Error('a AR devolveu HTML em vez de JSON');
      let dados;
      try { dados = JSON.parse(txt); } catch { throw new Error(`JSON incompleto/truncado (${bytes} bytes)`); }
      console.error(`download AR completo: ${bytes} bytes (tentativa ${t})`);
      return { dados, bytes };
    } catch (e) {
      ultimo = e; console.error(`download tentativa ${t}/${tentativas} falhou: ${e.message}`);
      if (t < tentativas) await dormir(esperaMs * t);
    } finally {
      await rm(tmp, { force: true }).catch(() => {});
    }
  }
  throw ultimo;
}
