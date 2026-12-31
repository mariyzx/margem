# Deploy e rollback

Todo push na `main` roda o CI. Só quando o CI inteiro passa (lint, testes, E2E, migrations, imagens de produção, gitleaks e Semgrep) o `.github/workflows/deploy.yml` dispara, via `workflow_run`, e publica exatamente o commit que o CI testou. Se a `main` já recebeu um commit mais novo, o job `check-latest` pula o deploy do antigo, sem entrar no environment `production`, e o CI do novo faz o deploy. O workflow manda o `.env` de produção para a VPS e chama `infra/scripts/deploy.sh <sha>` lá.

Na VPS, o app fica em `/opt/margem` (o `VPS_APP_DIR`). A pasta pertence ao usuário que o deploy usa via SSH e guarda o `.env` com os segredos, então o login `ubuntu` precisa de `sudo` para entrar. Não afrouxe a permissão da pasta.

## Conferência dos modelos de IA

No começo do job `deploy`, antes de configurar o SSH, o workflow roda `scripts/check-ai-models.mjs`, para esse código não rodar com a chave SSH em disco. Ele pega `GROQ_CHAT_MODEL` e `OPENROUTER_CHAT_MODEL` do secret `ENV_PRODUCTION` (sem valor lá, o padrão do `infra/docker-compose.prod.yml`) e confere nas listas públicas, sem chave:

- **OpenRouter** (`/api/v1/models`): o modelo existe, continua gratuito, aceita `response_format` e não expira nos próximos 30 dias.
- **Groq** (páginas [models](https://console.groq.com/docs/models.md) e [deprecations](https://console.groq.com/docs/deprecations.md)): o modelo está na lista e não foi anunciado como descontinuado.

**Só avisa, nunca bloqueia o deploy.** O aviso aparece no resumo do run no GitHub e, se houver `DISCORD_WEBHOOK_URL`, no Discord.

Quando avisar:

- **Problema com um modelo:** confirme na página do provedor, escolha um substituto (no OpenRouter, só `:free` com `response_format`), troque o padrão no `infra/docker-compose.prod.yml` (ou o valor no `ENV_PRODUCTION`, se estiver definido lá) e atualize o `docs/06-ia.md`.
- **"Não consegui conferir":** não quer dizer que o modelo sumiu. Foi rede, erro do provedor ou uma resposta que o script não aceita: formato desconhecido (tabela nova, preço ou data ilegível), resposta acima de 5 MB ou linha de tabela com mais de 2.000 caracteres. Confira à mão e, se o formato mudou, ajuste o script.

Para rodar na mão, na raiz do repositório: `node scripts/check-ai-models.mjs` (confere os padrões do compose).

## O que o script faz

1. Descobre a versão anterior em `.deploy/current`. No primeiro deploy, quando o arquivo ainda não existe, adota o que está rodando: marca as imagens dos containers atuais como `margem-api:<sha>` e `margem-web:<sha>`, usando o commit que estava no ar antes do checkout. O workflow guarda esse commit e passa ao script como `RUNNING_SHA`.
2. Faz checkout do commit em modo detached, apaga o build cache antigo (ver passo 5) e constrói as imagens `margem-api:<sha>` e `margem-web:<sha>`. A versão no ar continua atendendo durante o build. Se o build falhar, nada é trocado e o Discord recebe um aviso.
3. Sobe os containers com essa tag (`APP_IMAGE_TAG`), passa o mesmo sha como `APP_VERSION` (o release no Sentry) e recarrega o Caddy. Se `infra/observability/` mudou desde a versão anterior, reinicia OTel Collector, Prometheus, Tempo, Loki e Grafana. Eles leem a configuração de um bind mount só ao subir, e o `compose up` não recria um container quando só o arquivo montado muda. Sem isso, as regras de alerta de 22/12/2026 só passaram a valer no reboot de 25/12.
4. Espera até 150 s pelo `/health/ready` da api, pela página `/entrar` do web e por todos os arquivos de `/_next/static/` que a página `/` cita, testados de dentro dos containers. A última checagem pega uma imagem com o servidor Next de um build e os estáticos de outro: em 21/12/2026 um deploy manual reaproveitou do cache o `standalone` antigo junto com um `static` novo, e a `/` quebrou no navegador com três chunks em 404 enquanto a `/entrar` seguia inteira. Desde então o Dockerfile do web copia o `static` para dentro do `standalone` na etapa de build e leva os dois num único `COPY`. Se um dos dois containers reiniciar nesse tempo, desiste na hora em vez de esperar o fim do prazo.
5. Se ficar saudável, grava o sha em `.deploy/current` e em `.deploy/release.env` e apaga as imagens antigas. Ficam só a versão atual e a anterior. Também apaga o build cache do Docker que não foi usado nos últimos 3 dias (`BUILD_CACHE_MAX_AGE`, padrão `72h`). O cache recente fica, para o próximo build continuar rápido. Sem essa limpeza, o cache passou de 60 GB e disparou o alerta de disco em 09/12/2026. A mesma limpeza roda antes do build, para um disco cheio não impedir o deploy de se recuperar sozinho. Se qualquer prune falhar, o deploy segue normalmente.
6. Se não ficar saudável, volta o checkout e os containers para o sha de `.deploy/current`, espera ficar saudável e avisa no Discord (`DISCORD_WEBHOOK_URL` do `.env`). O job falha de qualquer jeito, para o erro aparecer no GitHub.

Depois do script, o workflow ainda confere `APP_URL/api/health/ready` de fora, passando pelo Caddy.

## Limites

- **Migrations não voltam.** O rollback troca as imagens, mas o banco fica com as migrations da versão nova. Uma migration precisa continuar compatível com o código anterior: primeiro adicionar (coluna nova, opcional), só num deploy seguinte remover ou tornar obrigatória.
- **O tempo fora do ar numa versão quebrada** é a detecção (imediata se o container reinicia, até 150 s se ele fica de pé mas não responde) mais o rollback. Deploy sem queda (blue-green) ficou para depois.
- **O health check externo não dispara rollback.** O último passo do workflow confere `APP_URL` passando pelo Caddy e pelo TLS, e só falha o job.
- **O deploy só roda a partir da `main`**, inclusive no disparo manual (`workflow_dispatch`).
- **O disparo manual não espera o CI.** Ele publica a ponta da `main` como está. Serve para refazer um deploy, não para pular um CI vermelho.
- **Imagens de antes do script** (`infra-api` e `infra-web`) não são apagadas sozinhas. Dá pra remover na mão depois do segundo deploy saudável.

## Comandos na mão

O compose precisa do `.deploy/release.env` para saber qual tag e qual `APP_VERSION` estão no ar. Sem ele, um `up` procuraria `margem-api:latest`, que não existe.

```bash
sudo bash -c 'cd /opt/margem && docker compose --env-file .env --env-file .deploy/release.env -f infra/docker-compose.prod.yml ps'
```

Para voltar uma versão:

```bash
sudo cat /opt/margem/.deploy/current
sudo docker image ls margem-api
sudo -u <usuário do deploy> bash -c 'cd /opt/margem && infra/scripts/deploy.sh <sha-anterior>'
```

Rode o script com o usuário do deploy, não como root, para os arquivos de `.deploy/` e o checkout continuarem com o mesmo dono. O dono aparece em `ls -ld /opt/margem`.

Rodar o script com um sha cuja imagem já existe reconstrói usando o cache do Docker e segue o mesmo fluxo.

## Versão do Node

A versão fica fixada no `.nvmrc`. O CI usa esse arquivo (`node-version-file`), os Dockerfiles usam a mesma tag `node:<versão>-alpine`, e o `engines` do `package.json` aceita só a mesma major. O `engineStrict` no `pnpm-workspace.yaml` faz o `pnpm install` recusar outra major. O `scripts/check-node-version.mjs` roda no CI e falha se os Dockerfiles ou o `engines` saírem do `.nvmrc`. Para atualizar o Node, mude os três lugares no mesmo PR, e confira se a tag `node:<versão>-alpine` já tem imagem arm64. A 26.15.0 saiu sem arm64, e o job ARM do CI barrou o build.

O `engines` aceita qualquer 26.x na máquina de quem desenvolve. Quem trava a versão exata é o CI e a imagem.

O job "Production images start" do CI roda num runner ARM, como a VPS, constrói as duas imagens, sobe a api com variáveis de produção (inclusive `OTEL_EXPORTER_OTLP_ENDPOINT`) e espera o `/health/ready` e o `/entrar`. Uma imagem que não sobe não passa do PR.
