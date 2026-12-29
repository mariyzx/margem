# 10/12/2026: site fora do ar por 11 dias

**Duração:** 10/12/2026 04:30 até 21/12/2026 ~20:45 (horário de Brasília).
**Impacto:** `margem.mwv.dev.br` recusava conexão nas portas 80 e 443. App, banco e filas continuaram de pé, sem perda de dados.
**Item:** MARGE-43.

## Linha do tempo

| Quando | O quê |
| --- | --- |
| 25/11 | Caddy sobe e fica com `0.0.0.0:443`. |
| 03/12 | `sudo tailscale serve --bg 3030` publica o Grafana na 443 do IP da Tailscale. Convive com o Caddy, que já estava de pé. |
| 10/12 04:25 | O `unattended-upgrades` instala o kernel 7.0.0-1020 e agenda o reboot para as 04:30 (`Automatic-Reboot-Time`). |
| 10/12 04:30 | Reboot. O `tailscaled` sobe antes do Docker e pega a 443. O Docker tenta subir o Caddy: `failed to bind host port 0.0.0.0:443/tcp: address already in use`, `Exited (128)`. O `restart: unless-stopped` não tenta de novo. Os outros containers sobem normais. |
| 10/12 a 21/12 | O UptimeRobot marca o site como fora e avisa só por e-mail. Os alertas do Grafana ficam em Normal. |
| 21/12 | A Mari percebe ao abrir o site. `tailscale serve reset`, `compose up -d caddy`, Grafana movido pra `:8443`, UptimeRobot ligado ao Discord. |

## Causa

Dois serviços disputando a porta 443 do host, e a ordem de boot decidindo quem fica com ela. A mudança de 03/12 foi feita na mão na VPS e só quebrou no primeiro reboot depois dela.

## Por que ninguém soube

- **UptimeRobot:** detectou, mas o único contato era o e-mail.
- **Grafana:** todos os alertas medem a api por dentro. Com o Caddy morto, não chegava nenhuma requisição. Erros 5xx e p95 viram 0/0, sem dado, e as regras usam `noDataState: OK`. Disco, fila e DLQ estavam normais de verdade. Nenhuma regra perguntava se a porta de entrada estava de pé.

## O que mudou

1. Grafana na Tailscale em `:8443`. Regra em `infra/monitoring.md`: nada além do Caddy escuta na 80 ou na 443 do host.
2. UptimeRobot avisa no Discord, além do e-mail.
3. Alerta **Container essencial fora do ar**: `absent()` no cAdvisor para caddy, api, web, postgres e redis, por 2 minutos.
4. Alerta **Nenhuma requisição chegando na api**: zero requisições em 15 minutos dispara, e sem dado também dispara (`noDataState: Alerting`). O monitor externo garante tráfego a cada 5 minutos.
5. `margem-boot.service`: depois do boot, `infra/scripts/boot.sh` faz `compose up -d` até a stack estar de pé e avisa no Discord se não conseguir.

## Lições

- O monitor externo é o alerta principal, não um extra. Ele precisa avisar num canal que alguém lê.
- Para métrica de tráfego, ausência de dado pode significar que está tudo morto. Decidir o `noDataState` regra por regra.
- Mudança que mexe em porta, boot ou serviço do sistema só está pronta depois de um `sudo reboot` de teste.
- Alerta que nunca foi testado de ponta a ponta não é confiável. Um exercício de incidente (MARGE-26) teria pegado isso.

## Depois: falso alarme em 25/12/2026

No reboot automático de 25/12 às 04:30, o alerta "Container essencial fora do ar" disparou para os cinco serviços com todos de pé, e o Grafana repetiu o aviso a cada 4 horas. Foram duas causas:

- **cAdvisor cego.** O Docker 29 usa o containerd image store (`driver-type: io.containerd.snapshotter.v1`). O cAdvisor v0.49.1 procura a camada de cada container no caminho antigo (`/var/lib/docker/image/overlayfs/layerdb/...`), não acha e descarta todos. Ele não exportava o rótulo `name` de nenhum container, e o painel "Memória por container" estava vazio fazia dias. O suporte entrou no cAdvisor v0.54.0, e as imagens novas saem em `ghcr.io/google/cadvisor`. MARGE-45.
- **Regras só no reboot.** O deploy de 22/12 não reiniciou o Grafana nem o Prometheus, então as regras novas e o `track_timestamps_staleness` só foram lidos no reboot. Agora o `deploy.sh` reinicia a stack de observabilidade quando `infra/observability/` muda.

Lição: um alerta novo precisa ser visto em Normal no Grafana logo depois do deploy, e uma métrica que ele usa precisa ter dado (`count(container_last_seen{name!=""})`). Uma regra que nunca carregou e um exporter que nunca funcionou passaram dias sem ninguém perceber.

## Depois: alarmes curtos em 26 e 29/12/2026

O mesmo alerta disparou para todos os serviços três vezes (26/12 às 08:23, 29/12 às 14:00 e às 15:55) e se resolveu sozinho em 1 ou 2 minutos. Os containers estavam de pé. O cAdvisor v0.61.1 rodava com 124,7 MiB de 128 MiB e já tinha lido 3,31 TB do disco: sem memória, ele relê do disco o tempo todo, o scrape atrasa e, com o `track_timestamps_staleness`, um scrape perdido apaga todas as séries de uma vez.

Mudanças (MARGE-46):

- O cAdvisor só coleta CPU e memória (`--enable_metrics=cpu,memory`), que é o que os painéis e alertas usam, e o limite subiu para 256 MiB.
- "Container essencial fora do ar" só avalia quando a série do próprio cAdvisor existe. Se o cAdvisor some, quem avisa é o alerta novo "cAdvisor sem métricas de containers", depois de 10 minutos.

Lição: alerta por ausência precisa saber diferenciar "o alvo sumiu" de "quem mede sumiu".
