// Descoberta do URL do ficheiro de iniciativas da AR (nunca guardado; obtido a cada execução).
export const UA = 'Mozilla/5.0 (compatible; PulsoAbertoIngest/0.2; +https://github.com/pulsoaberto/plataforma)';
const START = 'https://www.parlamento.pt/Cidadania/Paginas/DAIniciativas.aspx';
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#38;/g, '&');

const PAGINAS_CONHECIDAS = {
  XVII: '/Cidadania/Paginas/DAIniciativas.aspx?t=57465a4a5353424d5a576470633278686448567959513d3d&Path=02d532a0-1048-4df4-8c96-9529d9e57f1b',
};

export class EstruturaAlterada extends Error {}

/** Resumo curto da resposta (para diagnosticar bloqueios/páginas de manutenção sem expor dados). */
export function diagnostico(res, corpo) {
  const trecho = corpo.replace(/\s+/g, ' ').slice(0, 160);
  return `HTTP ${res.status}, ${res.headers.get('content-type') ?? '?'}, ${corpo.length} bytes, titulo/inicio: ${trecho}`;
}

/** Devolve a página da legislatura (HTML e URL) onde estão as ligações dos ficheiros abertos. */
export async function paginaLegislatura(leg, fetchFn = fetch) {
  const r1 = await fetchFn(START, { headers: { 'user-agent': UA } });
  if (!r1.ok) throw new Error(`pagina inicial HTTP ${r1.status}`);
  const h1 = await r1.text();
  const m1 = h1.match(new RegExp(`<a[^>]+href="([^"]+)"[^>]*>\\s*(?:<[^>]+>\\s*)*${leg}\\s+Legislatura`, 'i'));
  if (!m1) throw new EstruturaAlterada(`ligacao "${leg} Legislatura" nao encontrada`);
  const url = new URL(decode(m1[1]), START).toString();
  const r2 = await fetchFn(url, { headers: { 'user-agent': UA } });
  if (!r2.ok) throw new Error(`pagina legislatura HTTP ${r2.status}`);
  return { url, html: await r2.text() };
}

/** @param {string} leg numeral romano, ex. 'XVII' */
export async function descobrirUrl(leg, fetchFn = fetch) {
  const r1 = await fetchFn(START, { headers: { 'user-agent': UA } });
  let url2;
  if (!r1.ok && PAGINAS_CONHECIDAS[leg]) {
    // A AR bloqueia por vezes a página inicial (403 ao runner) mas serve a página da legislatura: tenta a ligação conhecida.
    console.warn(`aviso: pagina inicial HTTP ${r1.status}; a usar ligacao conhecida da legislatura`);
    url2 = new URL(PAGINAS_CONHECIDAS[leg], START).toString();
  } else {
  if (!r1.ok) throw new Error(`pagina inicial HTTP ${r1.status}`);
  const h1 = await r1.text();
  const m1 = h1.match(new RegExp(`<a[^>]+href="([^"]+)"[^>]*>\\s*(?:<[^>]+>\\s*)*${leg}\\s+Legislatura`, 'i'));
  if (m1) url2 = new URL(decode(m1[1]), START).toString();
  else if (PAGINAS_CONHECIDAS[leg]) {
    // A AR serve por vezes a página inicial sem a lista de legislaturas: usa a última ligação conhecida.
    console.warn(`aviso: ligacao "${leg} Legislatura" ausente (${diagnostico(r1, h1)}); a usar ligacao conhecida`);
    url2 = new URL(PAGINAS_CONHECIDAS[leg], START).toString();
  } else throw new EstruturaAlterada(`ligacao "${leg} Legislatura" nao encontrada (${diagnostico(r1, h1)})`);
  }
  const r2 = await fetchFn(url2, { headers: { 'user-agent': UA } });
  if (!r2.ok) throw new Error(`pagina legislatura HTTP ${r2.status}`);
  const h2 = await r2.text();
  const m2 = h2.match(new RegExp(`href="([^"]*fich=Iniciativas${leg}_json[^"]*)"`, 'i'));
  if (!m2) throw new EstruturaAlterada(`href Iniciativas${leg}_json nao encontrado`);
  return new URL(decode(m2[1]), url2).toString();
}
