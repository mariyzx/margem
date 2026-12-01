# ADR-015: Editor com laterais recolhíveis e texto largo opcional

- **Status:** Aceita
- **Data:** 2026-11-30

## Contexto

O layout do editor ficou diferente do protótipo. Na janela de 1222 px usada na comparação, o texto tinha cerca de 500 px. Só copiar o protótipo não daria mais espaço para escrever. O design system também limitava a linha a 680 px, sem outra opção.

## Decisão

1. A barra lateral e a margem fecham separadamente. Com as duas fechadas, o texto fica centralizado.
2. O texto tem até 680 px por padrão. A pessoa pode escolher até 900 px.
3. As preferências ficam só no navegador, sem dados da nota.
4. As perguntas ficam perto dos trechos, em uma única lista, sem mudar o documento.
5. O material abre em um painel separado. Abrir o painel não registra que a pessoa abriu o material.
6. Entrar no modo Estudar não abre a margem. O botão dela mostra o total de perguntas.

## Alternativas

- **Um único modo foco:** teria um estado a mais e não deixaria fechar só uma das laterais.
- **Sempre usar 900 px:** deixaria as linhas longas demais para a leitura.
- **Separar perguntas alinhadas e sem posição em duas listas:** apagaria o estado de um cartão quando ele mudasse de lista.
- **Desmontar as áreas fechadas:** apagaria rascunhos, respostas e envios em andamento.

## Consequências

- O layout precisa medir trechos e cartões quando o texto ou os tamanhos mudam.
- Se não for possível medir, ou em telas menores que 1024 px, as perguntas aparecem em uma lista normal.
- A opção de 900 px é uma exceção ao limite padrão do design system.
- As preferências não são sincronizadas entre aparelhos.
- O app sempre reserva o espaço da barra de rolagem da página (`scrollbar-gutter: stable`, com `overflow-y: scroll` nos navegadores sem esse suporte). Sem isso, a barra que aparece ou some muda a largura do texto, move os cartões e faz a barra aparecer e sumir de novo, em um ciclo de medições.
- Os botões e campos compartilhados (`Button` e `Field`) têm no mínimo 44 px de altura abaixo de 768 px, para o toque no celular.
