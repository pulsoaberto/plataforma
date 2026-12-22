import { descobrirUrl } from './descobrir.js';
import { descarregarJson } from './download.js';
import { carregarOpenAR } from './openar.js';

/** Descarrega o ficheiro de iniciativas da AR (com repetições: o servidor devolve por vezes HTML).
 *  Se a AR estiver inacessível, cai para a fonte de reserva openAR (com guarda de frescura). */
export async function carregarIniciativas(leg, { tentativas = 4, esperaMs = 15000, fetchFn = fetch, reserva = true } = {}) {
  let ultimo;
  for (let t = 1; t <= tentativas; t++) {
    try {
      const url = await descobrirUrl(leg, fetchFn);
      const { dados } = await descarregarJson(url, { fetchFn });
      return dados.filter((i) => i.IniLeg === leg);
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
