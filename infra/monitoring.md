# Monitoramento externo e erros (Fase 0)

## Rastreamento de erros (Sentry)

1. Crie um projeto no plano gratuito do Sentry (ADR-020). O GlitchTip aceita o mesmo DSN, se um dia for preciso trocar.
2. Copie o DSN para `SENTRY_DSN` (API + Next server) e `NEXT_PUBLIC_SENTRY_DSN` (navegador) no `.env` de produção.
3. Opcional: defina `SENTRY_AUTH_TOKEN` nos secrets do CI para enviar source maps no build.

## Monitor externo de disponibilidade

1. Crie um monitor HTTP gratuito (UptimeRobot ou Better Stack).
2. Aponte para `GET https://<seu-dominio>/api/health/ready` (intervalo de 5 minutos).
3. Configure o alerta para o **Discord**, no mesmo webhook do Grafana (Integrations → Discord), além do e-mail. Ele é o único alerta que enxerga a porta de entrada caída: no incidente de 10/12/2026 o aviso foi só por e-mail e passou 11 dias sem ninguém ver (`docs/incidentes/2026-12-10-caddy-fora-do-ar.md`).
4. Teste de ponta a ponta: crie um monitor temporário para uma URL que dá 404 (ex.: `https://<seu-dominio>/api/nao-existe`), com o contato do Discord marcado, e confira a mensagem no canal. Pausar o monitor não serve: pausa não gera alerta.

## Stack de observabilidade na VPS

O `docker-compose.prod.yml` sobe OTel Collector, Prometheus (30 dias, até 2 GB), Tempo e Loki (7 dias), Grafana, node_exporter e cAdvisor numa rede `observability` interna. Os limites somam cerca de 2 GB de memória e cabem nas 2 CPUs da instância. Nenhum desses serviços publica porta na internet: só o Grafana escuta em `127.0.0.1:3030`, e só ele tem saída pra internet (pro webhook do Discord).

### Antes do primeiro deploy

Adicionar ao secret `ENV_PRODUCTION`:

```bash
GRAFANA_ADMIN_PASSWORD=<gere com: openssl rand -base64 24>
DISCORD_WEBHOOK_URL=<webhook do canal de alertas>
GRAFANA_ROOT_URL=<URL do Grafana na Tailscale, ex.: https://margem-vps.<tailnet>.ts.net:8443>
```

Sem as duas primeiras, o compose recusa subir o Grafana. Para criar o webhook: no Discord, Configurações do canal → Integrações → Webhooks → Novo webhook → Copiar URL.

### Acessar o Grafana pela Tailscale

Uma vez, na VPS (com a Tailscale já instalada e logada):

```bash
sudo tailscale serve --bg --https=8443 3030
tailscale serve status
```

O `tailscale serve` publica o `127.0.0.1:3030` só pra sua tailnet, com HTTPS na porta 8443. O endereço que ele mostra (`https://<máquina>.<tailnet>.ts.net:8443`) é o `GRAFANA_ROOT_URL`.

**Nada além do Caddy escuta na 80 ou na 443 da VPS.** O `tailscale serve` sem `--https` usa a 443 no IP da Tailscale. Isso convive com o Caddy enquanto ele já está de pé, mas no boot o `tailscaled` sobe antes do Docker, pega a porta e o Caddy morre com `address already in use`. Foi a causa do incidente de 10/12/2026. Sem Tailscale, dá pra usar um túnel SSH: `ssh -L 3030:127.0.0.1:3030 vps` e abrir http://localhost:3030.

O login é `admin` com a senha do `GRAFANA_ADMIN_PASSWORD`. Os painéis ficam na pasta **Margem** e os alertas em Alerting → Alert rules. Painéis e alertas vêm do repositório (`infra/observability/grafana/`), então mudanças pela interface não persistem: altere os arquivos e faça deploy.

### Testar o Discord

Alerting → Contact points → `discord` → **Test**. A mensagem chega no canal.

## Subir a stack depois de um reboot

O `unattended-upgrades` reinicia a VPS às 04:30 quando um pacote pede (`/etc/apt/apt.conf.d/51margem-unattended`). Na volta, o Docker sobe os containers pelo `restart: unless-stopped`, mas não tenta de novo um container que falhou ao subir, como o Caddy com a porta ocupada. O `margem-boot.service` cobre isso: depois do Docker e da Tailscale, roda `infra/scripts/boot.sh`, que faz `compose up -d` até `caddy`, `api`, `web`, `postgres` e `redis` estarem rodando e o `/health/ready` da api responder (até 12 tentativas, 10 s entre elas, cada comando do compose limitado a 60 s e o laço todo a 400 s, para o aviso sair antes dos 600 s do `TimeoutStartSec`). Se não conseguir, avisa no Discord. Ele usa o `.deploy/release.env` para saber a tag no ar, como os comandos na mão de `infra/deploy.md`.

Instalar uma vez, na VPS:

```bash
sudo cp /opt/margem/infra/systemd/margem-boot.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable margem-boot.service
sudo systemctl start margem-boot.service
journalctl -u margem-boot --no-pager | tail -5
```

O serviço roda como root e só chama o compose: não escreve nada em `.deploy/`. Se o unit mudar no repositório, repita o `cp` e o `daemon-reload`.

Toda mudança que mexe em porta, boot ou serviço do sistema precisa de um teste com `sudo reboot` antes de ser dada como pronta.
