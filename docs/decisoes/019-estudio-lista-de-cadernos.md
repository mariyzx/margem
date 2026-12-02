# ADR-019: Estúdio abre a lista de cadernos

- **Status:** Aceita
- **Data:** 2026-12-02
- **Substitui:** a decisão 8 da [ADR-018](018-barra-em-todas-as-telas.md)

## Contexto

O item "Estúdio do caderno" abria o Estúdio do caderno atual, que a pessoa não via nem escolhia. Com vários cadernos, ela não sabia de qual caderno era o material. Mari propôs separar por caderno dentro do Estúdio.

## Decisão

1. A barra mostra um item "Estúdio", sem o nome do caderno. Ele leva sempre para `/estudio`, aparece mesmo sem caderno atual e fica destacado em `/estudio` e em `/estudio/[notebookId]`.
2. `/estudio` mostra um cartão por caderno, na mesma ordem da barra.
3. Cada cartão mostra a cor e o nome do caderno, "Você domina X%" e "N fontes · M práticas". O cartão inteiro é um link para `/estudio/[notebookId]`.
4. O Estúdio de um caderno continua com os três modos e a mesma lógica (ADR-006). O título do topo vira `Estúdio / <caderno>`, e "Estúdio" é um link para `/estudio`.
5. A busca e o "+" continuam usando o caderno atual. Entrar no Estúdio de um caderno ainda conta como visitar esse caderno.
6. A API ganha `GET /studio`, com um resumo por caderno da pessoa: fontes, práticas, itens de revisão, dominados e `mastery`. Ela filtra por dono e não traz cadernos nem fontes apagados.
7. O domínio do caderno é a soma dos itens dominados de todas as fontes ÷ a soma dos itens de revisão de todas as fontes, arredondado. Não é a média das porcentagens das fontes. Sem itens de revisão, `mastery` é `null`.

## Alternativas consideradas

- **Um seletor de caderno no topo da tela atual:** a escolha fica visível, mas a tela ainda abre num caderno implícito.
- **Tudo junto, agrupado por caderno, com a sessão guiada misturando cadernos:** é maior, muda a API, "Ler e praticar" e "Pergunte ao caderno". Fica para depois.
- **Voltar ao último caderno do Estúdio ao clicar na barra:** economiza um clique, mas traz de volta um estado escondido.
- **O Estúdio dentro de cada caderno:** já descartado na ADR-018.

## Consequências

- Um clique a mais para entrar no Estúdio de um caderno.
- O caderno atual continua valendo para a busca e o "+".
- O estado do Estúdio de um caderno se perde ao voltar para a lista, como antes.
- O resumo considera só os cadernos de que a pessoa é dona.
