# ADR-020: Erros no plano gratuito do Sentry, não no GlitchTip

- **Status:** Aceita
- **Data:** 2026-12-09
- **Substitui:** a parte de erros da ADR-010

## Contexto

A ADR-010 previa o GlitchTip para erros, com o plano gratuito do Sentry como alternativa. Na prática, a api e o web foram ligados ao Sentry desde a Fase 0 (`@sentry/nestjs` e `@sentry/nextjs`, com `SENTRY_DSN` e `NEXT_PUBLIC_SENTRY_DSN`), e nenhum container do GlitchTip chegou ao `docker-compose.prod.yml`. A VPS tem 2 CPUs e a stack de observabilidade já reserva cerca de 2 GB de memória. O GlitchTip auto-hospedado precisaria de web, worker, Postgres e Redis próprios.

## Decisão

Erros com stack trace vão para o plano gratuito do Sentry (sentry.io), na api e no web, com release igual ao commit do deploy (`APP_VERSION`). O código usa só o SDK do Sentry, que o GlitchTip também aceita. Trocar de destino é só trocar o DSN.

Antes de sair da VPS, o evento passa pelo `scrubSentryEvent` (`apps/api/src/observability/sentry.ts`), que remove cookies, headers de autenticação, corpo da requisição, email e IP. Falhas causadas pelo conteúdo ou pelo link da pessoa não são enviadas (ver `docs/11-observabilidade.md`, etapa 4).

## Alternativas consideradas

- **GlitchTip auto-hospedado:** dados ficam na VPS, mas são mais quatro containers numa máquina de 2 CPUs. Fica como saída se o Sentry mudar o plano gratuito ou se o volume de erros estourar a cota.
- **GlitchTip Cloud no plano gratuito:** mesma troca de DSN. Cota menor que a do Sentry.
- **Só logs no Loki:** sem agrupamento de erros, sem release e sem alerta de erro novo.

## Consequências

- Stack traces e mensagens de erro saem da VPS para um serviço de terceiro. Por isso o scrub dos eventos é obrigatório, e erro novo não deve carregar conteúdo de nota, link ou dado pessoal na mensagem.
- O plano gratuito tem cota mensal de eventos. Erros esperados (4xx, falhas causadas pela pessoa) ficam de fora para não gastar cota com ruído.
- Nada do código depende do Sentry além do SDK, então a decisão é reversível.
