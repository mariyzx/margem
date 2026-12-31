# Margem

**Um caderno que te faz lembrar, não só reler.**

[English](README.en.md) · [Abrir o app](https://margem.mwv.dev.br/)

Margem é um app de estudo ativo. Você escreve a nota com as próprias palavras, marca o que quer lembrar e o app te testa no dia certo com revisão espaçada. Funciona no navegador e como PWA no celular: escreve no computador depois da aula, revisa no ônibus.

<p align="center">
  <img src="docs/assets/editor.png" alt="Editor com trechos marcados como lacuna e perguntas na margem" width="70%">
  <img src="docs/assets/revisao-celular.png" alt="Revisão do dia no celular" width="25%">
</p>

<p align="center">
  <img src="docs/assets/estudio.png" alt="Estúdio com o domínio de cada material e as práticas" width="48%">
  <img src="docs/assets/editor-escuro.png" alt="A mesma nota no tema escuro" width="48%">
</p>

## Por que existe

Assistir aula e reler anotação dá a sensação de que você aprendeu, mas o conteúdo não fixa. O que fixa é tentar lembrar (_retrieval practice_) e voltar ao assunto no intervalo certo (_spacing_). Ferramentas como o Notion organizam bem e não fazem ninguém lembrar de nada.

O Margem foi feito em cima dessas duas ideias. A pesquisa que embasa as decisões está em [`docs/01-pesquisa-aprendizagem.md`](docs/01-pesquisa-aprendizagem.md).

## Como funciona

- **Cadernos por matéria** com editor de blocos (TipTap), painéis laterais recolhíveis e modo de leitura largo.
- **Lacunas:** o marca-texto amarelo marca o trecho que vai sumir no modo Estudar.
- **Perguntas na margem**, presas ao trecho de onde saíram.
- **Nota de memória primeiro:** você escreve o que lembra, depois abre o material (texto colado, PDF ou link) e completa. Cada bloco guarda de onde veio.
- **Fontes e busca:** envio de PDF (bucket privado), importação de links com proteção anti-SSRF e busca no caderno. A busca é híbrida (texto + vetores) com Elasticsearch e Ollama; em produção, por enquanto, ela roda só como busca textual no Postgres.
- **Estúdio:** visão geral de domínio por material, práticas (quiz, flashcards, lacunas, "por quê?"), sessão guiada e "Pergunte ao caderno".
- **IA opcional com a própria conta:** conecte OpenRouter (OAuth PKCE) ou Groq (chave criptografada no servidor) para sugerir lacunas/perguntas, conferir respostas e gerar práticas — ou use o botão de prompt pronto sem precisar de chave.
- **Revisão do dia** com FSRS (`ts-fsrs`). O app decide quando cada lacuna, pergunta e prática volta.
- **Seus dados são seus:** página de privacidade, exportação dos dados e exclusão da conta pelo próprio app.
- Login com Google, tema claro (papel) e escuro, foco visível e suporte a "reduzir movimento".

### O que vem depois

| Fase                                                                       | Status    |
| -------------------------------------------------------------------------- | --------- |
| 0. Base: monorepo, CI/CD, deploy, segurança, backup                        | ✅ pronta |
| 1. Núcleo sem IA: cadernos, editor, lacunas, perguntas, revisão            | ✅ pronta |
| 2. Fontes e busca: PDF, links anti-SSRF, fila BullMQ, busca híbrida        | ✅ pronta |
| 3. IA do usuário e Estúdio: OpenRouter/Groq, práticas, Pergunte ao caderno | ✅ pronta |
| Observabilidade: traces, métricas, logs, SLOs e alertas no Discord         | ✅ pronta |
| 4. Turma: tema da semana, edição colaborativa, quiz ao vivo                | 🔜        |

Roadmap completo em [`docs/09-roadmap.md`](docs/09-roadmap.md).

## Princípios

1. **A IA nunca escreve a nota por você.** Ela confere, pergunta e explica depois do erro ([ADR-001](docs/decisoes/001-ia-confere-nao-escreve.md)).
2. **Tudo funciona sem IA.** A IA é opcional e usa a conta da própria pessoa (OpenRouter ou Groq), com chave criptografada no servidor e nunca exposta no navegador ([ADR-013](docs/decisoes/013-ia-so-com-conta-da-pessoa.md)).
3. **Custo zero de infraestrutura.** Roda numa VPS ARM gratuita da Oracle, com serviços auto-hospedados.

## Stack

TypeScript de ponta a ponta, num monorepo pnpm + Turborepo.

| Parte                            | Tecnologias                                                                            |
| -------------------------------- | -------------------------------------------------------------------------------------- |
| `apps/web`                       | Next.js, Tailwind v4, Radix/shadcn, TipTap, Motion, PWA                                |
| `apps/api`                       | NestJS, Prisma, PostgreSQL, Redis, BullMQ, S3 (RustFS / Oracle), Elasticsearch, Ollama |
| `packages/srs`                   | Wrapper do `ts-fsrs`, sem dependência de framework                                     |
| `packages/shared`                | Schemas Zod usados pela web e pela API                                                 |
| `packages/ui`, `packages/config` | Componentes e tokens do design system                                                  |
| Infra                            | Docker Compose, Caddy, GitHub Actions, VPS ARM (Oracle Always Free)                    |
| Observabilidade                  | OpenTelemetry, OTel Collector, Prometheus, Tempo, Loki, Grafana, Sentry                |
| Qualidade                        | Vitest, Playwright, ESLint, Semgrep                                                    |

## Decisões de arquitetura

Cada escolha que não é óbvia tem um ADR com contexto, alternativas e consequências, em [`docs/decisoes/`](docs/decisoes/). Alguns exemplos:

- [Por que FSRS e não SM-2](docs/decisoes/004-fsrs.md)
- [Web pra escrever, celular pra revisar](docs/decisoes/008-web-escreve-celular-revisa.md)
- [Fila com BullMQ atrás de uma interface](docs/decisoes/009-fila-bullmq.md)
- [Observabilidade com OpenTelemetry e Grafana auto-hospedado](docs/decisoes/010-observabilidade-otel-grafana.md)

A documentação completa (produto, telas, modelo de dados, segurança, observabilidade) está em [`docs/`](docs/).

## Rodando localmente

Pré-requisitos: Node 26 (a versão exata está no `.nvmrc`; `nvm use` resolve), pnpm e Docker.

```bash
git clone https://github.com/mariyzx/margem.git
cd margem
cp .env.example .env

docker compose -f infra/docker-compose.yml up -d   # postgres, redis, s3 (RustFS), elasticsearch, ollama e a stack de observabilidade
pnpm install

set -a && source .env && set +a                     # o Prisma não lê o .env da raiz sozinho
pnpm db:migrate

pnpm dev
```

- Web: http://localhost:3000
- API: http://localhost:3001

Para entrar localmente, crie um cliente OAuth no Google Cloud com o redirect `http://localhost:3001/auth/google/callback` e preencha `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REDIRECT_URI` no `.env`.

Alguns recursos precisam de um passo a mais:

- **Upload de PDF:** preencha `AWS_ACCESS_KEY_ID=margem_s3_dev` e `AWS_SECRET_ACCESS_KEY=margem_s3_dev_secret`, as credenciais padrão do RustFS local. Sem elas, o upload responde 503.
- **Busca por vetores:** baixe o modelo de embeddings com `docker compose -f infra/docker-compose.yml exec ollama ollama pull nomic-embed-text`. Sem ele, a busca usa só o texto. Os vetores são gerados na importação, então materiais importados antes de baixar o modelo precisam ser importados de novo.
- **Conectar uma conta de IA:** gere uma chave com `openssl rand -base64 32` e coloque em `AI_KEYS_MASTER_KEY`.

### Observabilidade local

Com `OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318` no `.env`, a API manda traces, métricas e logs pro OTel Collector. O Grafana fica em http://localhost:3030 (`admin`/`admin` no primeiro acesso), com os painéis da pasta **Margem**: visão geral dos SLOs, API, filas e ingestão, IA e busca. Dá pra ir de uma linha de log direto pro trace da requisição, inclusive atravessando a fila de ingestão. Sem a variável, a telemetria fica desligada.

Em produção, a mesma stack roda na VPS com amostragem por cauda, remoção de dados sensíveis no Collector e alertas no Discord; o Grafana só é acessível pela Tailscale. Detalhes em [`docs/11-observabilidade.md`](docs/11-observabilidade.md) e [`infra/monitoring.md`](infra/monitoring.md).

### Outros comandos

```bash
pnpm test          # testes unitários (Vitest) em todos os pacotes
pnpm test:e2e      # testes end-to-end (Playwright)
pnpm lint && pnpm typecheck
```

## Segurança

Todo endpoint confere se o dado pertence ao usuário (ou à turma dele) e existe teste de acesso indevido pra cada um. Os serviços internos não têm porta pública, os segredos ficam fora do repositório (o CI roda gitleaks e Semgrep) e o backup do banco é criptografado. Detalhes em [`docs/10-seguranca.md`](docs/10-seguranca.md).

## Autora

Feito por [Mariana Werneck](https://github.com/mariyzx), pra estudar e pros amigos estudarem junto.

## Licença

[MIT](LICENSE)
