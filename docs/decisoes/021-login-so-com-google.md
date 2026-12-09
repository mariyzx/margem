# ADR-021: Login só com Google

- **Status:** Aceita
- **Data:** 2026-12-09

## Contexto

O Margem entrava por link mágico no e-mail ou pelo Google. Em produção não há SMTP configurado, então o link mágico nunca chegava a ninguém, mas o `/entrar` ainda mostrava o formulário de e-mail e `POST /auth/magic-link` seguia aberto.

Manter o link mágico custa caro para o que entrega:
- Ele precisa de um provedor de e-mail, que é mais um serviço e mais um segredo na VPS.
- É uma superfície de ataque própria: bombardeio de e-mail, enumeração de contas, token reaproveitado. Cada uma pede limite por e-mail, por IP, teto diário, auditoria e runbook.
- Ele guarda dado pessoal a mais: o e-mail de quem pediu o link, mesmo sem conta, numa tabela de tokens.

## Decisão

1. A única forma de entrar é o Google (OAuth com `state` e PKCE, só conta com `email_verified`).
2. O fluxo do link mágico sai inteiro: `POST /auth/magic-link`, `POST /auth/verify`, a página `/entrar/verificar`, o envio de e-mail, o limite por e-mail, o teto diário, os eventos `auth.magic_link_*` e as variáveis `SMTP_*`, `MAIL_FROM` e `MAGIC_LINK_DAILY_CAP`.
3. A tabela `MagicLinkToken` é apagada por migration.
4. O Mailpit sai do compose de dev e do CI. O E2E cria a sessão direto no Postgres do teste, sem rota de teste na api.

## Alternativas consideradas

- **Manter o link mágico atrás de uma flag** (`MAGIC_LINK_ENABLED`, desligada em produção): foi a primeira versão do PR. Tira o formulário da produção, mas mantém o código, a tabela, os limites e a superfície de ataque, que continuariam pedindo manutenção sem uso.
- **Configurar SMTP em produção:** traz de volta um serviço e um segredo, e todo o custo de proteção acima, para um público que já tem conta Google.
- **Adicionar GitHub ou outro provedor OAuth agora:** não há pedido para isso. Fica para quando alguém precisar.

## Consequências

- Quem não tem conta Google não entra.
- Rodar o app localmente exige um cliente OAuth do Google (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`).
- Menos código de auth, menos tabelas e menos dado pessoal guardado.
- Voltar a ter login por e-mail exige uma nova ADR e reimplementar o fluxo.
