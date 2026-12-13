# Pulso Aberto

Plataforma pública e independente que espelha as iniciativas da Assembleia da República: fase, proponentes, votação por partido, agenda e estatísticas, sempre com ligação ao registo oficial.

**Estado:** Fase A live em [pulsoaberto.pt](https://pulsoaberto.pt/), só consulta. A Fase B (votação pública anónima) só abre com tração e checklist legal/privacidade cumprida. Não é uma sondagem.

## Princípios

- Neutralidade: regras objetivas e iguais para todas as iniciativas e partidos; só siglas, sem logótipos nem fotos de partidos.
- Privacidade por desenho: sem contas na Fase A, sem cookies de seguimento/publicidade e sem dados pessoais no repositório público.
- Código aberto; segredos fora do repositório (GitHub Secrets).
- Orçamento zero até validação: GitHub Actions + Cloudflare Free.

## Estrutura

- `apps/web` — site Astro estático publicado como Worker com assets.
- `apps/api` — API preparada para a Fase B; não é o caminho crítico da Fase A.
- `jobs/ingest` — ingestão/normalização dos dados abertos da AR e estatísticas.
- `jobs/instagram`, `jobs/reels` — geração/publicação editorial com regras objetivas.
- `jobs/aprovacao` — pré-visualização e aprovação por Telegram.
- `jobs/contactos` — divulgação institucional por Brevo, com paragem à primeira devolução/queixa.
- `jobs/crescimento`, `jobs/vigia` — relatórios e vigia das tarefas agendadas/site.
- `docs/` — planos, regras editoriais e inventário operacional.
- `assets/` — pacotes publicados/agendados do Instagram e Reels.

## Desenvolvimento

Requer Node.js 22 ou superior.

```bash
npm ci
npm test
npm run check:secrets
```

O build completo do site depende dos dados gerados pela ingestão; ver `.github/workflows/site.yml`.
