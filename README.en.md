# Margem

**A notebook that makes you remember, not just reread.**

[Português](README.md) · [Open the app](https://margem.mwv.dev.br/)

Margem is an active-learning study app. You write notes in your own words, mark what you want to remember, and the app quizzes you on the right day using spaced repetition. It runs in the browser and as a PWA on your phone: write on the laptop after class, review on the bus.

> The app interface and the project docs are in Brazilian Portuguese.

<p align="center">
  <img src="docs/assets/editor.png" alt="Editor with highlighted cloze gaps and questions in the margin" width="70%">
  <img src="docs/assets/revisao-celular.png" alt="Daily review on a phone" width="25%">
</p>

<p align="center">
  <img src="docs/assets/estudio.png" alt="Studio with mastery per source and practice decks" width="48%">
  <img src="docs/assets/editor-escuro.png" alt="The same note in the dark theme" width="48%">
</p>

## Why

Watching lectures and rereading notes feels like learning, but it doesn't stick. What sticks is trying to recall (_retrieval practice_) and coming back at the right interval (_spacing_). Tools like Notion are great at organizing and do nothing to make you remember.

Margem is built around those two ideas. The research behind the product decisions is in [`docs/01-pesquisa-aprendizagem.md`](docs/01-pesquisa-aprendizagem.md).

## How it works

- **Notebooks per subject** with a block editor (TipTap), collapsible sidebars and optional wide reading width.
- **Cloze gaps:** the yellow highlighter marks text that disappears in Study mode.
- **Questions in the margin**, anchored to the passage they came from.
- **Memory first:** you write what you remember, then open the source material (pasted text, PDF or link) and fill in the rest. Each block records where it came from.
- **Sources and search:** PDF uploads (private S3 bucket), link imports with SSRF protection, and notebook search. Search is hybrid (text + vectors) with Elasticsearch and Ollama; production currently runs plain text search on Postgres.
- **Studio:** mastery overview per source, practice decks (quiz, flashcards, cloze, "why?"), guided sessions, and "Ask the notebook".
- **Optional bring-your-own AI:** connect OpenRouter (OAuth PKCE) or Groq (server-encrypted key) to suggest gaps/questions, grade answers and generate practice — or use the ready-to-paste prompt button without any key.
- **Daily review** scheduled with FSRS (`ts-fsrs`). The app decides when each gap, question and practice item comes back.
- **Your data is yours:** privacy page, data export and account deletion, all inside the app.
- Google sign-in, light (paper) and dark themes, visible focus and reduced-motion support.

### Roadmap

| Phase                                                                            | Status  |
| -------------------------------------------------------------------------------- | ------- |
| 0. Foundation: monorepo, CI/CD, deploy, security, backups                        | ✅ done |
| 1. Core without AI: notebooks, editor, gaps, questions, review                   | ✅ done |
| 2. Sources and search: PDFs, SSRF-safe links, BullMQ queue, hybrid search        | ✅ done |
| 3. Bring-your-own AI & Studio: OpenRouter/Groq, practice decks, Ask the notebook | ✅ done |
| Observability: traces, metrics, logs, SLOs and Discord alerts                    | ✅ done |
| 4. Study groups: weekly topic, collaborative editing, live quiz                  | 🔜      |

## Principles

1. **AI never writes the note for you.** It checks, asks and explains after you get something wrong ([ADR-001](docs/decisoes/001-ia-confere-nao-escreve.md)).
2. **Everything works without AI.** AI is optional and uses each person's own account (OpenRouter or Groq), with keys encrypted on the server and never exposed to the browser ([ADR-013](docs/decisoes/013-ia-so-com-conta-da-pessoa.md)).
3. **Zero infrastructure cost.** Runs on a free Oracle ARM VPS with self-hosted services.

## Stack

TypeScript end to end, in a pnpm + Turborepo monorepo.

| Part                             | Technologies                                                                           |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `apps/web`                       | Next.js, Tailwind v4, Radix/shadcn, TipTap, Motion, PWA                                |
| `apps/api`                       | NestJS, Prisma, PostgreSQL, Redis, BullMQ, S3 (RustFS / Oracle), Elasticsearch, Ollama |
| `packages/srs`                   | Framework-free wrapper around `ts-fsrs`                                                |
| `packages/shared`                | Zod schemas shared by web and API                                                      |
| `packages/ui`, `packages/config` | Design system components and tokens                                                    |
| Infra                            | Docker Compose, Caddy, GitHub Actions, ARM VPS (Oracle Always Free)                    |
| Observability                    | OpenTelemetry, OTel Collector, Prometheus, Tempo, Loki, Grafana, Sentry                |
| Quality                          | Vitest, Playwright, ESLint, Semgrep                                                    |

## Architecture decisions

Every non-obvious choice has an ADR with context, alternatives and consequences in [`docs/decisoes/`](docs/decisoes/) (in Portuguese). For example: why FSRS instead of SM-2, why the web is for writing and the phone is for reviewing, and why the job queue sits behind an interface.

## Running locally

Requirements: Node 26 (the exact version is in `.nvmrc`; `nvm use` picks it up), pnpm and Docker.

```bash
git clone https://github.com/mariyzx/margem.git
cd margem
cp .env.example .env

docker compose -f infra/docker-compose.yml up -d   # postgres, redis, s3 (RustFS), elasticsearch, ollama and the observability stack
pnpm install

set -a && source .env && set +a                     # Prisma doesn't read the root .env on its own
pnpm db:migrate

pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:3001

To sign in locally, create an OAuth client in Google Cloud with the redirect `http://localhost:3001/auth/google/callback` and fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `GOOGLE_REDIRECT_URI` in `.env`.

Some features need one more step:

- **PDF uploads:** set `AWS_ACCESS_KEY_ID=margem_s3_dev` and `AWS_SECRET_ACCESS_KEY=margem_s3_dev_secret`, the default credentials of the local RustFS. Without them, uploads return 503.
- **Vector search:** download the embedding model with `docker compose -f infra/docker-compose.yml exec ollama ollama pull nomic-embed-text`. Without it, search uses text only. Vectors are generated at import time, so sources imported before downloading the model need to be imported again.
- **Connecting an AI account:** generate a key with `openssl rand -base64 32` and set it as `AI_KEYS_MASTER_KEY`.

### Local observability

With `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` in `.env`, the API sends traces, metrics and logs to the OTel Collector. Grafana runs at http://localhost:3030 (`admin`/`admin` on first login) with the dashboards in the **Margem** folder: SLO overview, API, queues and ingestion, AI and search. You can jump from a log line straight to the request's trace, even across the ingestion queue. Without the variable, telemetry stays off.

In production the same stack runs on the VPS with tail sampling, sensitive-data scrubbing in the Collector and Discord alerts; Grafana is only reachable over Tailscale. Details (in Portuguese) in [`docs/11-observabilidade.md`](docs/11-observabilidade.md) and [`infra/monitoring.md`](infra/monitoring.md).

```bash
pnpm test          # unit tests (Vitest) across all packages
pnpm test:e2e      # end-to-end tests (Playwright)
pnpm lint && pnpm typecheck
```

## Security

Every endpoint checks that the data belongs to the user (or their study group), and each one has a test for unauthorized access. Internal services have no public ports, secrets stay out of the repo (CI runs gitleaks and Semgrep), and database backups are encrypted. Details in [`docs/10-seguranca.md`](docs/10-seguranca.md).

## Author

Built by [Mariana Werneck](https://github.com/mariyzx) to study with, and for her friends to study together.

## License

[MIT](LICENSE)
