import { descobrirUrl, UA } from './descobrir.js';
import { carregarOpenAR } from './openar.js';

/** Descarrega o ficheiro de iniciativas da AR (com repetições: o servidor devolve por vezes HTML).
 *  Se a AR estiver inacessível, cai para a fonte de reserva openAR (com guarda de frescura). */
export async function carregarIniciativas(leg, { tentativas = 4, esperaMs = 15000, fetchFn = fetch, reserva = true } = {}) {
  let ultimo;
  for (let t = 1; t <= tentativas; t++) {
    try {
      const url = await descobrirUrl(leg, fetchFn);
      const res = await fetchFn(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(180000) });
      if (!res.ok) throw new Error(`download HTTP ${res.status}`);
      const txt = await res.text();
      if (txt.trimStart().startsWith('<')) throw new Error('a AR devolveu HTML em vez de JSON');
      return JSON.parse(txt).filter((i) => i.IniLeg === leg);
    } catch (e) {
      ultimo = e; console.error(`tentativa ${t}/${tentativas} falhou: ${e.message}`);
      if (t < tentativas) await new Promise((r) => setTimeout(r, esperaMs * t));
    }
  }
  if (reserva) {
    console.error(`AR inacessível (${ultimo.message}); a tentar fonte de reserva openAR`);
    const { iniciativas, dadosAte } = await carregarOpenAR(leg, { fetchFn });
    console.error(`openAR: ${iniciativas.length} iniciativas, dados até ${dadosAte}`);
    return iniciativas;
  }
  throw new Error(`Não foi possível obter os dados da AR: ${ultimo.message}`, { cause: ultimo });
}
