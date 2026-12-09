# Monitoramento externo e erros (Fase 0)

## Rastreamento de erros (Sentry)

1. Crie um projeto no plano gratuito do Sentry (ADR-020). O GlitchTip aceita o mesmo DSN, se um dia for preciso trocar.
2. Copie o DSN para `SENTRY_DSN` (API + Next server) e `NEXT_PUBLIC_SENTRY_DSN` (navegador) no `.env` de produção.
3. Opcional: defina `SENTRY_AUTH_TOKEN` nos secrets do CI para enviar source maps no build.

## Monitor externo de disponibilidade

1. Crie um monitor HTTP gratuito (UptimeRobot ou Better Stack).
2. Aponte para `GET https://<seu-dominio>/api/health/ready` (intervalo de 5 minutos).
3. Configure alerta para e-mail ou Telegram/Discord quando retornar status diferente de `200`.

## Stack de observabilidade na VPS

O `docker-compose.prod.yml` sobe OTel Collector, Prometheus (30 dias, até 2 GB), Tempo e Loki (7 dias), Grafana, node_exporter e cAdvisor numa rede `observability` interna. Os limites somam cerca de 2 GB de memória e cabem nas 2 CPUs da instância. Nenhum desses serviços publica porta na internet: só o Grafana escuta em `127.0.0.1:3030`, e só ele tem saída pra internet (pro webhook do Discord).

### Antes do primeiro deploy

Adicionar ao secret `ENV_PRODUCTION`:

```bash
GRAFANA_ADMIN_PASSWORD=<gere com: openssl rand -base64 24>
DISCORD_WEBHOOK_URL=<webhook do canal de alertas>
GRAFANA_ROOT_URL=<URL do Grafana na Tailscale, ex.: https://margem-vps.<tailnet>.ts.net>
```

Sem as duas primeiras, o compose recusa subir o Grafana. Para criar o webhook: no Discord, Configurações do canal → Integrações → Webhooks → Novo webhook → Copiar URL.

### Acessar o Grafana pela Tailscale

Uma vez, na VPS (com a Tailscale já instalada e logada):

```bash
sudo tailscale serve --bg 3030
tailscale serve status
```

O `tailscale serve` publica o `127.0.0.1:3030` só pra sua tailnet, com HTTPS. O endereço que ele mostra é o `GRAFANA_ROOT_URL`. Sem Tailscale, dá pra usar um túnel SSH: `ssh -L 3030:127.0.0.1:3030 vps` e abrir http://localhost:3030.

O login é `admin` com a senha do `GRAFANA_ADMIN_PASSWORD`. Os painéis ficam na pasta **Margem** e os alertas em Alerting → Alert rules. Painéis e alertas vêm do repositório (`infra/observability/grafana/`), então mudanças pela interface não persistem: altere os arquivos e faça deploy.

### Testar o Discord

Alerting → Contact points → `discord` → **Test**. A mensagem chega no canal.
