# Estúdio com a lista de cadernos: desenho

- **Data:** 2026-12-02
- **Status:** aprovada pela Mari em 2026-12-02
- **Base:** ADR-006 (três modos) e ADR-018 (barra em todas as telas)
- **Substitui:** a decisão 8 da ADR-018 ("O Estúdio é um item único da barra e usa o caderno atual"), pela ADR-019

## Objetivo

Hoje o item da barra se chama "Estúdio do caderno" e abre o Estúdio do **caderno atual**, o último que a pessoa abriu nesta aba. A pessoa não vê qual é esse caderno e não consegue trocá-lo sem abrir uma nota dele. Quem tem vários cadernos não sabe de qual caderno está vendo o material.

Com esta mudança, o item da barra vira "Estúdio" e abre uma lista com todos os cadernos. A pessoa escolhe o caderno e entra no Estúdio dele, que continua igual ao de hoje.

## Decisões

1. A barra mostra um item **"Estúdio"**, sem o nome do caderno embaixo. Ele leva sempre para `/estudio`, aparece mesmo sem caderno atual e fica destacado em `/estudio` e em `/estudio/[notebookId]`.
2. A nova tela `/estudio` mostra um cartão por caderno, **na mesma ordem da barra**.
3. Cada cartão mostra a cor e o nome do caderno, "Você domina X%" e "N fontes · M práticas". O cartão inteiro é um link para `/estudio/[notebookId]`.
4. O Estúdio de um caderno continua com os três modos e a mesma lógica (ADR-006). O título do topo vira `Estúdio / <caderno>`, e "Estúdio" é um link para `/estudio`.
5. A busca e o "+" continuam usando o caderno atual. Entrar no Estúdio de um caderno ainda conta como visitar esse caderno.

## Fora do escopo

- Uma sessão guiada que misture fontes de vários cadernos.
- Mostrar no cartão as práticas pendentes de aprovação ou a fonte mais fraca.
- Guardar o modo, a leitura ou a sessão do Estúdio de um caderno ao voltar para a lista. Esse estado continua só na memória, como hoje (ADR-018).
- Mudar a busca, o caderno atual, o "+" ou as outras telas.
- Turma: o resumo considera só os cadernos de que a pessoa é dona, como o resto do Estúdio hoje.

## Telas e endereços

| Tela | Endereço | Barra |
| --- | --- | --- |
| Lista de cadernos do Estúdio | `/estudio` | sim |
| Estúdio de um caderno | `/estudio/[notebookId]` | sim |

### Barra

- O texto do item passa de "Estúdio do caderno" para "Estúdio". O nome do caderno sai de baixo dele.
- A ordem dos itens continua a mesma: Revisão do dia, Estúdio, Assistente de IA.
- O item usa `aria-current="page"` e o fundo `selected` nas duas telas do Estúdio.
- No celular, escolher o item fecha o menu, como nas outras telas.

### Lista de cadernos (`/estudio`)

- O `h1` é "Estúdio". O título da janela é "Estúdio".
- Os cartões ficam numa grade que se ajusta à largura, como os cartões de fonte da visão geral. O estilo reaproveita o do `SourceCard`, com os tokens do design system (`docs/07-design-system.md`). Esta tela não está no protótipo.
- A ordem e os nomes vêm da lista de cadernos que a barra já carrega. O resumo da API só completa os números. Um caderno criado ou renomeado em outra tela aparece na lista sem recarregar a página.

Conteúdo de cada cartão:

| Situação | O que aparece |
| --- | --- |
| Caderno com itens de revisão | "Você domina X%" e "N fontes · M práticas" |
| Caderno com fontes, sem itens de revisão | só "N fontes · M práticas", sem porcentagem |
| Caderno sem fontes | o cartão em tom apagado com "Ainda sem material"; ele continua sendo um link |
| Resumo ainda carregando | o nome do caderno e um esqueleto no lugar dos números |

Textos no singular e no plural: "1 fonte", "2 fontes", "1 prática", "2 práticas", "0 práticas".

Estados da tela:

| Estado | O que aparece |
| --- | --- |
| Nenhum caderno | "Crie seu primeiro caderno" e a mesma descrição da barra |
| Resumo falhou | os cartões com nome, a mensagem de erro e "Tentar de novo" |
| Sessão expirada (401) | vai para `/entrar`, como as outras telas do layout |

### Estúdio de um caderno (`/estudio/[notebookId]`)

- O título do topo vira `Estúdio / <caderno>`. "Estúdio" é um link para `/estudio`. Abaixo de 640 px, só "Estúdio" aparece, e o nome do caderno continua disponível para leitores de tela, como hoje.
- Caderno inexistente: o botão "Voltar aos cadernos", que hoje abre a última nota, vira **"Voltar ao Estúdio"** e leva para `/estudio`.
- O resto da tela não muda.

## Cálculo do domínio do caderno

- O domínio do caderno é **a soma dos itens dominados de todas as fontes ÷ a soma dos itens de revisão de todas as fontes**, arredondado. Não é a média das porcentagens das fontes, para que uma fonte com 2 itens não pese o mesmo que uma com 40.
- "Item dominado" segue a regra de 27/11/2026 (`docs/02-funcionalidades.md` §7): a última avaliação foi "difícil" ou "fácil", e o item nunca revisado conta como não dominado.
- Os itens de uma fonte são as práticas aprovadas dela e as perguntas aprovadas das notas da pessoa ligadas a ela, como no Estúdio de um caderno.
- Sem nenhum item de revisão, `mastery` é `null`.
- "Práticas" é o número de práticas aprovadas do caderno, a soma dos baralhos de todas as fontes.
- "Fontes" conta as fontes não apagadas do caderno, em qualquer status.
- Por construção, a soma dos números das fontes em `GET /notebooks/:id/studio` é igual aos números do caderno em `GET /studio`. Um teste confere isso.

## API

### `GET /studio`

Resposta (schema Zod `studioNotebooksSchema` em `packages/shared/src/studio.ts`):

```json
{
  "notebooks": [
    { "id": "nb_1", "sources": 4, "practices": 37, "reviewItems": 40, "mastered": 26, "mastery": 65 }
  ]
}
```

- Considera só os cadernos com `ownerId` igual ao da pessoa e `deletedAt` nulo. A resposta não traz nome nem cor, porque a web usa os da barra.
- Traz um registro para cada caderno da pessoa, inclusive os sem fontes, com zeros e `mastery: null`.
- Faz as consultas em lote para todos os cadernos, sem uma consulta por caderno.
- A rota fica no `StudioController` com `@RequirePolicy("read", "notebook")`, como `GET /notebooks`. O `PolicyGuard` deixa passar rotas sem esse decorator, e é ele que devolve 401 sem sessão. Como a rota não recebe id, o filtro por dono acontece na consulta.

### Organização no back

- O trecho de `StudioOverviewService` que junta práticas, perguntas e últimas avaliações por fonte vira uma função reaproveitada pelas duas rotas. Ela recebe uma lista de cadernos e devolve as últimas avaliações por fonte.
- `masteryOf` continua sendo o único lugar que calcula o domínio.
- `GET /notebooks/:id/studio` continua com a mesma resposta.

## Organização do código na web

- `app/(app)/estudio/page.tsx`: a nova tela.
- `components/studio/notebook-card.tsx`: o cartão de caderno.
- `components/studio/notebook-list-rules.ts`: junta a lista da barra com o resumo e monta os textos de cada cartão. Fica como função pura, com testes próprios.
- `lib/api.ts`: `fetchStudioNotebooks()`.
- `components/shell-context.tsx`: `/estudio` e `/estudio/...` contam como a tela `studio`.
- `components/notebook-sidebar.tsx` e `components/app-shell.tsx`: o link do Estúdio passa a ser sempre `/estudio`, e o item deixa de depender do caderno atual.
- `messages/pt-br.ts`: os novos textos. "Estúdio do caderno" sai.
- `app/(app)/estudio/[notebookId]/page.tsx`: o link no título e "Voltar ao Estúdio".

## Segurança e observabilidade

- `GET /studio` filtra por dono na consulta. O teste de acesso indevido cria cadernos para duas pessoas e confere que nenhuma vê os da outra (regra 8 do AGENTS).
- Cadernos apagados e fontes apagadas não entram no resumo.
- A rota usa o log e o trace que as outras rotas do Estúdio já usam. Não entra métrica nova.

## Testes (TDD)

Cada comportamento começa com um teste que falha.

### API

- O resumo soma dominados e itens de todas as fontes, e não faz a média das porcentagens.
- O caderno sem fontes aparece com zeros e `mastery: null`.
- O caderno com fontes e sem itens de revisão tem `mastery: null`.
- A soma dos números das fontes em `GET /notebooks/:id/studio` é igual aos números do caderno em `GET /studio`.
- Os cadernos e as fontes apagados ficam de fora.
- Os cadernos de outra pessoa nunca aparecem.
- Pedir sem sessão devolve 401.

### Web, funções e componentes

- As regras da lista: a ordem da barra, o caderno sem resumo, o plural, o caderno sem material e o domínio nulo.
- O cartão: com domínio, sem domínio, sem material e carregando. O cartão inteiro é um link com nome acessível.
- A tela: nenhum caderno, erro com "Tentar de novo" e 401 indo para `/entrar`.
- A barra: o item "Estúdio" aparece sem caderno atual, aponta para `/estudio` e fica destacado nas duas telas.
- O Estúdio de um caderno: "Estúdio" no título leva para `/estudio`, e o caderno inexistente mostra "Voltar ao Estúdio".

### E2E (Playwright, build de produção)

- Barra → "Estúdio" → lista → cartão → Estúdio do caderno → "Estúdio" no título → lista, com a barra parada durante as trocas.
- No celular, o menu fecha ao escolher "Estúdio".
- Teclado: chegar a um cartão com Tab e abrir com Enter.

## Documentação

- **ADR-019:** "Estúdio abre a lista de cadernos". Ela substitui a decisão 8 da ADR-018. A ADR-018 ganha uma nota "Decisão 8 substituída pela ADR-019", e o índice em `docs/decisoes/README.md` ganha a linha nova.
- `docs/02-funcionalidades.md` §7: a lista de cadernos antes dos três modos, com a regra de domínio do caderno. A linha 21 passa a citar `/estudio`.
- `docs/03-jornada-e-telas.md`: a tela nova na tabela de telas e as rotas.
- `docs/05-modelo-de-dados.md` não muda, porque não há mudança no schema.

## Entrega

- Branch `feat/studio-notebooks`, num worktree separado, a partir de `main`.
- Um commit por tarefa do plano, só com o ok da Mari. O push e o PR também só saem com o ok dela.
- Antes do PR: lint, typecheck, testes unitários, e2e no build de produção e a revisão do ai-forge.

## Critérios de aceite

- [ ] Clicar em "Estúdio" na barra sempre abre `/estudio`, com ou sem caderno atual.
- [ ] `/estudio` mostra todos os cadernos na ordem da barra, com domínio e contagens corretos.
- [ ] O domínio do caderno é igual à soma dos dominados ÷ a soma dos itens das fontes dele.
- [ ] O caderno sem material aparece apagado e abre a tela vazia que já existe.
- [ ] No Estúdio de um caderno, "Estúdio" no título volta para a lista.
- [ ] `GET /studio` nunca devolve cadernos de outra pessoa, nem cadernos ou fontes apagados.
- [ ] A ADR-019 foi criada, e a ADR-018, o README das decisões e os docs 02 e 03 foram atualizados.
