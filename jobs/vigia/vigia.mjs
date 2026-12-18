// Vigia geral: deteta tarefas planeadas que não arrancaram ou falharam, e páginas do site em baixo.
// Um único ponto de alerta: uma issue ("Vigia: ...") criada/atualizada/fechada automaticamente (o GitHub envia email só ao criar e a cada problema novo).
// Uso: node vigia.mjs [--seco]   (--seco: não mexe em issues; só imprime). Env: GH_TOKEN, GITHUB_REPOSITORY.
import { readFileSync, readdirSync, appendFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { avaliar, resumoMarkdown } from './src/avaliar.mjs';
import { extrairCrons } from './src/cron.mjs';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const WF = path.join(AQUI, '..', '..', '.github', 'workflows');
const { GH_TOKEN, GITHUB_REPOSITORY: REPO = 'pulsoaberto/plataforma', GITHUB_STEP_SUMMARY } = process.env;
const seco = process.argv.includes('--seco');
const TITULO = 'Vigia: tarefas planeadas ou páginas com problemas';
const MARCA = 'vigia-chaves:';
if (!GH_TOKEN) { console.error('Sem GH_TOKEN'); process.exit(1); }

async function gh(p, { method = 'GET', body } = {}) {
  for (let t = 1; ; t++) {
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}${p}`, {
        method, signal: AbortSignal.timeout(20000),
        headers: { authorization: `Bearer ${GH_TOKEN}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'pulso-vigia', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.status >= 500 && t < 3) { await new Promise((s) => setTimeout(s, 2000 * t)); continue; }
      if (!r.ok) throw new Error(`GitHub API ${method} ${p}: HTTP ${r.status}`);
      return r.status === 204 ? null : r.json();
    } catch (e) {
      if (t >= 3 || /HTTP 4/.test(e.message)) throw e;
      await new Promise((s) => setTimeout(s, 2000 * t));
    }
  }
}

async function verSite(url) {
  let detalhe = '';
  for (let t = 0; t < 2; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000), redirect: 'follow', headers: { 'user-agent': 'pulso-vigia' } });
      if (r.status === 200) return { url, ok: true };
      detalhe = `HTTP ${r.status}`;
    } catch (e) { detalhe = e.name === 'TimeoutError' ? 'sem resposta em 15 s' : `erro de rede: ${e.cause?.code ?? e.message}`; }
    await new Promise((s) => setTimeout(s, 3000));
  }
  return { url, ok: false, detalhe };
}

const inventario = JSON.parse(readFileSync(path.join(AQUI, 'inventario.json'), 'utf8'));
const { default_branch: principal } = await gh('');
const estados = new Map((await gh('/actions/workflows?per_page=100')).workflows.map((w) => [path.basename(w.path), w.state]));
const workflows = readdirSync(WF).filter((f) => f.endsWith('.yml')).map((f) => ({
  ficheiro: f, crons: extrairCrons(readFileSync(path.join(WF, f), 'utf8')), estado: estados.get(f),
}));
const runs = {};
for (const w of workflows) if (w.estado) runs[w.ficheiro] = // ficheiro novo ainda desconhecido do GitHub (ramo por fundir): sem histórico
   (await gh(`/actions/workflows/${w.ficheiro}/runs?per_page=30`)).workflow_runs;
const sites = await Promise.all((inventario.sites ?? []).map(verSite));

const agora = new Date();
const { problemas, linhas } = avaliar({ agora, workflows, runs, inventario, principal, sites });
const resumo = resumoMarkdown({ agora, problemas, linhas, sites });
console.log(resumo);
if (GITHUB_STEP_SUMMARY) appendFileSync(GITHUB_STEP_SUMMARY, resumo + '\n');
if (seco) process.exit(0);

// --- Ponto único de alerta: issue com marcador de chaves (deduplica sem estado externo) ---
const abertas = await gh('/issues?state=open&per_page=100');
const issue = abertas.find((i) => !i.pull_request && i.title === TITULO);
const execucao = process.env.GITHUB_RUN_ID ? `\n\nExecução da vigia: https://github.com/${REPO}/actions/runs/${process.env.GITHUB_RUN_ID}` : '';
const chaves = problemas.map((p) => p.chave).sort();
if (!problemas.length) {
  if (issue) {
    await gh(`/issues/${issue.number}/comments`, { method: 'POST', body: { body: `✅ Resolvido: tudo normal às ${agora.toISOString().slice(0, 16)}Z. A fechar.${execucao}` } });
    await gh(`/issues/${issue.number}`, { method: 'PATCH', body: { state: 'closed', state_reason: 'completed' } });
  }
  process.exit(0);
}
const corpo = `${resumo}\n\n_Esta issue é gerida automaticamente (\`jobs/vigia\`): fecha-se sozinha quando tudo voltar ao normal. Inventário: \`docs/vigia-tarefas-planeadas.md\`._${execucao}\n<!-- ${MARCA} ${chaves.join('|')} -->`;
if (!issue) {
  await gh('/issues', { method: 'POST', body: { title: TITULO, body: corpo } });
} else {
  const antes = new Set((issue.body?.match(new RegExp(`<!-- ${MARCA} (.*?) -->`))?.[1] ?? '').split('|').filter(Boolean));
  const novos = problemas.filter((p) => !antes.has(p.chave));
  await gh(`/issues/${issue.number}`, { method: 'PATCH', body: { body: corpo } }); // edição não envia email
  if (novos.length) {
    // Anti-spam: cada comentário = um email. No máximo um alerta por dia; o corpo da issue fica sempre atualizado.
    const comentarios = await gh(`/issues/${issue.number}/comments?per_page=100`);
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(agora);
    const jaHoje = comentarios.some((c) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(new Date(c.created_at)) === hoje);
    if (jaHoje) console.log('alerta da vigia já registado hoje; sem novo comentário');
    else await gh(`/issues/${issue.number}/comments`, { method: 'POST', body: { body: `Novo(s) problema(s):\n${novos.map((p) => `- ${p.texto}`).join('\n')}${execucao}` } });
  }
}
