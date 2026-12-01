# Layout do editor: desenho

- **Data:** 2026-11-30
- **Status:** aprovada pela Mari
- **Protótipo aprovado:** https://claude.ai/artifact/HKQha1p7zhmaMhnD7VdouY (privado)
- **Protótipo original:** https://claude.ai/artifact/GS6sowqTnYUSbEDanFLokZ (telas Web e Nova nota)
- **Ordem:** antes da [spec de subnotas](2026-11-30-subnotas-design.md)

## Objetivo

Deixar o editor parecido com o protótipo e dar mais espaço para escrever. A pessoa pode fechar a barra lateral e a margem separadamente. Com as duas fechadas, o texto fica centralizado.

## Decisões aprovadas

1. Texto e margem ficam em uma única folha, separados por uma linha.
2. A barra lateral tem um botão "«" ao lado do nome Margem. Quando ela está fechada, o botão "Cadernos" aparece no topo.
3. A margem abre e fecha por um botão no topo. Quando está fechada, o botão mostra o número de perguntas.
4. O texto tem até 680 px por padrão. A opção "Texto largo" aumenta o limite para 900 px.
5. O material de apoio abre em um painel por cima da nota.
6. Entrar no modo Estudar não abre a margem automaticamente.
7. No computador, as escolhas de layout ficam salvas no navegador.

## Fora do escopo

- Turma, presença e "Compartilhar", que são da fase 4.
- Etiquetas no topo da nota.
- Redimensionar as áreas arrastando ou criar atalhos de teclado para o layout.
- Salvar o layout na conta ou sincronizar entre aparelhos.
- Mudar o documento da nota, as regras de estudo ou os recursos de IA.

## Folha e largura

| Estado | Largura máxima da folha |
| --- | --- |
| Normal, com margem | 1092 px: 680 de texto + 112 de espaço + 300 de margem |
| Normal, sem margem | 792 px |
| Larga, com margem | 1312 px |
| Larga, sem margem | 1012 px |

- Esses valores são limites. Se faltar espaço, o texto diminui, sem criar rolagem horizontal na página.
- Na opção normal com margem, a folha tem 1092 px, e não os 1100 px do protótipo original. Assim, o texto fica com exatamente 680 px.
- A folha fica centralizada no espaço disponível. A coluna da margem tem 300 px.
- O título usa 46 px, com linha de 50 px. O corpo continua com 18 px e linha de 1,75.
- No computador, o texto tem 56 px de espaço em cada lado. A partir de 768 px e abaixo de 1024 px, são 32 px. Abaixo de 768 px, são 20 px, e o título usa 32 px, com linha de 38 px.
- A linha superior da folha é azul no modo Escrever e amarela no modo Estudar.
- Blocos de código longos rolam dentro do próprio bloco.

`packages/config` ganha `sidebar`, `line`, `hover` e `selected`, com os valores do design system nos temas claro e escuro. Os limites de 680 px, 900 px e 300 px também viram tokens. Os componentes não usam cores nem larguras soltas.

## Barra lateral

No computador, a ordem é:

1. nome Margem, tema e botão "«";
2. busca no caderno selecionado;
3. Revisão do dia, Estúdio do caderno e Assistente de IA;
4. cadernos, com o total de notas, e "Novo caderno";
5. conta e saída, como hoje.

A busca sai de cima da nota e vai para a barra lateral, sem mudar como funciona. Ela só aparece quando há um caderno selecionado. Com a barra fechada, é preciso abri-la para buscar. Fechar a barra não apaga o texto da busca.

A barra fechada não ocupa espaço nem recebe foco. O foco vai para "Cadernos" ao fechar e para "«" ao abrir. "Cadernos" também aparece quando não há nota, durante o carregamento e ao criar um caderno.

Abaixo de 768 px, a barra continua abrindo por cima da nota. Essa abertura é separada da preferência do computador e nunca fica salva.

### Total de notas

`NotebookDto` ganha `noteCount?: number`, inteiro e não negativo. `GET /notebooks` conta no banco todas as notas ativas do caderno, sem usar o limite de 100 da lista. A consulta mantém o filtro de dono. Um caderno recém-criado devolve `0`.

Se uma resposta antiga não tiver `noteCount`, o total não aparece. Depois de criar ou apagar uma nota com sucesso, o front atualiza o total. Não há migration.

## Topo da nota

O topo mostra:

- "Cadernos", se a barra lateral estiver fechada;
- caderno, nota e estado do salvamento;
- Escrever/Estudar;
- Material;
- "Texto largo";
- botão da margem.

Os controles passam para outra linha quando falta espaço. O nome da nota pode ser cortado com reticências, mas o nome completo continua acessível. Sem nota aberta, ficam só "Cadernos" e o contexto disponível.

`page.tsx` mantém uma barra superior fixa na estrutura da página. `NoteWorkspace` coloca os controles da nota em uma área dessa barra usando um portal do React. Assim, o topo não é recriado nem animado ao trocar de nota, e `NoteWorkspace` continua cuidando do título, do salvamento e do modo. O portal só é criado depois que essa área existe na tela. No celular, essa barra também tem o botão do menu e substitui o cabeçalho atual.

"Material" e os botões das laterais usam `aria-expanded`. "Texto largo" e Escrever/Estudar usam `aria-pressed`. O botão da margem inclui o total de perguntas em seu nome acessível.

No modo Escrever, o total soma as perguntas aprovadas e as pendentes. No modo Estudar, conta só as aprovadas. Sugestões de lacuna não entram no total.

## Barra de formatação

No modo Escrever, uma barra abaixo do topo mostra Negrito, Itálico, Título, Lista, Código, Lacuna e Pergunta. O topo e essa barra ficam fixos durante a rolagem em telas a partir de 768 px. No celular, só o topo fica fixo.

- Os botões usam os comandos atuais do TipTap. "Título" cria um `h2`, e "Código" cria um bloco de código.
- Negrito, Itálico, Título, Lista, Código e Lacuna indicam com `aria-pressed` se estão ativos.
- Clicar em um botão mantém a seleção no editor.
- "Lacuna" e "Pergunta" só funcionam com um trecho válido selecionado. Quando estão desativados, um texto associado explica: "Selecione um trecho pra usar Lacuna ou Pergunta."
- A barra de seleção e a fixa usam a mesma função para criar lacunas e preparar perguntas, com as mesmas regras de âncora.
- O menu "/" e a barra de seleção continuam disponíveis.

Ao ir até um trecho, a rolagem considera a altura do topo fixo para não esconder o texto.

## Margem

A margem é parte da folha e tem duas áreas:

1. **Área geral:** título, ações da IA, sugestões de lacuna, correção das respostas, perguntas sem posição e mensagens.
2. **Área alinhada:** perguntas aprovadas e pendentes, além do formulário de uma pergunta nova que tenha trecho.

`AiReviewPanel` continua pedindo sugestões e mostrando as de lacuna. As perguntas pendentes passam a ser cartões na área alinhada, com as mesmas ações Aprovar e Descartar. No modo Estudar, elas não aparecem, como hoje.

### Alinhamento

`NoteEditorApi` ganha uma função só de leitura para encontrar a posição vertical de uma âncora:

1. procurar o trecho pelo `blockId` e pelo texto, com `findQuoteRange`;
2. usar a posição do começo do trecho;
3. se o trecho não for encontrado, usar o começo do bloco;
4. se o bloco também não existir, colocar a pergunta na área geral.

Perguntas com status `orphaned` sempre ficam na área geral. Medir posições nunca muda o documento, a âncora ou seu status, e não dispara o salvamento.

As posições são calculadas em relação à folha, não à janela. Uma função pura recebe a posição desejada e a altura de cada cartão. Ela ordena os cartões pela posição do trecho e usa o `id` para desempatar. Depois, coloca cada cartão na posição desejada ou logo abaixo do anterior, com 12 px entre eles. O primeiro cartão começa depois da área geral. Por isso, perguntas próximas podem ficar um pouco abaixo do trecho, mas nunca uma sobre a outra.

A ordem no HTML é a mesma da tela, para o foco seguir a ordem certa. A folha cresce se os cartões passarem do fim do texto. Os parágrafos não mudam de lugar.

O alinhamento é recalculado quando:

- o texto, as perguntas, o rascunho ou o modo mudam;
- um cartão muda de altura, por exemplo, ao mostrar uma resposta;
- a largura do editor ou a área geral muda;
- as fontes ou imagens terminam de carregar;
- a margem volta a abrir.

`ResizeObserver` acompanha os tamanhos, e `requestAnimationFrame` junta várias mudanças em um único cálculo. O app não guarda posições iguais às anteriores, o que evita cálculos em sequência. Os observadores e cálculos pendentes são cancelados quando a nota fecha. Os cartões não são animados enquanto a pessoa escreve.

Enquanto as posições não ficam prontas, ou se a medição falhar, os cartões aparecem em uma lista normal. Assim, nenhuma pergunta fica escondida.

Abaixo de 1024 px, a margem fica abaixo do texto, também em uma lista normal. O botão continua podendo abrir e fechar essa área.

### Margem fechada

A margem fechada continua montada, mas fica fora do layout, da navegação por teclado e dos leitores de tela. Assim, fechá-la não apaga perguntas em escrita, respostas, correções ou sugestões. Trocar de nota ou de modo continua limpando esses dados como hoje.

- Ao fechar ou abrir, o foco continua no botão da margem, que está sempre visível.
- "Virar pergunta" abre a margem e leva o foco ao formulário, inclusive a partir de "O que faltou na sua memória".
- Quando a pessoa pede sugestões da IA, o resultado não abre a margem se ela a fechou durante a espera. O total de perguntas é atualizado.
- Entrar no modo Estudar mantém a margem como está. A pessoa usa o botão com o total para abri-la e responder.

## Material de apoio

"Material" abre o painel à direita, por cima da nota. Ele tem 360 px no computador e ocupa toda a largura abaixo de 768 px. O painel sempre começa fechado quando a pessoa abre uma nota, e essa escolha não fica salva.

Abrir o painel **não** é o mesmo que abrir o material:

- O painel mostra as opções para adicionar uma fonte. Se já houver uma, mostra o estado atual dela.
- Só o botão "Abrir o material", dentro do painel, chama `onOpenMaterial`, salva `materialOpenedAt` e muda a origem dos próximos blocos para `material`.
- Se o material já tiver sido aberto, o painel mostra o conteúdo. Fechar e abrir o painel não muda o registro.
- `sourceId`, `materialOpenedAt` e a origem de cada bloco seguem as regras atuais.

No computador, o painel não bloqueia a nota. A pessoa pode ler o material e escrever ao mesmo tempo, mesmo que ele cubra parte da tela. Ele fica abaixo da área fixa do topo, para o botão "Material" continuar disponível. Abaixo de 768 px, ele vira uma janela em tela cheia, com foco preso dentro dela.

O painel usa um portal, para não depender da animação da nota. Sua estrutura não muda quando a largura da tela passa de 768 px, para não apagar formulários. Enquanto a nota estiver aberta, ele também continua montado quando fechado. Assim, não apaga formulários, envios em andamento ou resultados de "O que faltou na sua memória". Fechado, ele não recebe foco nem aparece para leitores de tela.

Ao abrir, o foco vai para o botão de fechar. No computador, Esc fecha o painel se o foco estiver dentro dele. No celular, Esc sempre fecha. Se um menu ou uma janela estiver aberto dentro do painel, Esc fecha esse item primeiro. Depois, o foco volta para "Material". A exceção é "Virar pergunta": o painel fecha, a margem abre, e o foco vai para o formulário.

## Preferências

O navegador guarda em `margem:editor-layout`:

```json
{ "version": 1, "sidebarOpen": true, "marginOpen": true, "wide": false }
```

- O valor é validado com Zod. Se estiver ausente, inválido ou em outra versão, o app usa os padrões acima.
- A leitura acontece antes de mostrar a tela já autenticada. Assim, o layout não muda de repente ao carregar e não causa erro de hidratação.
- Se o navegador bloquear o armazenamento, os botões continuam funcionando até a página recarregar.
- Mudar uma opção não muda as outras. As preferências não mudam com a nota, o caderno ou o modo.
- O conteúdo guardado se limita à versão e às três opções, sem ids ou dados da nota.
- Abaixo de 768 px, `sidebarOpen` e `wide` não têm efeito, e "Texto largo" não aparece. Já `marginOpen` continua valendo, com a margem abaixo do texto.

## Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `apps/web/src/lib/use-editor-layout.ts` | ler, validar e salvar as preferências |
| `apps/web/src/lib/margin-layout.ts` | calcular as posições dos cartões, sem acessar a tela |
| `apps/web/src/lib/use-margin-layout.ts` | medir a tela e acompanhar mudanças de tamanho |
| `apps/web/src/components/note-topbar.tsx` | mostrar os controles da nota |
| `apps/web/src/components/editor/editor-toolbar.tsx` | mostrar a barra de formatação |
| `apps/web/src/components/editor/editor-actions.ts` | criar lacunas e preparar perguntas para as duas barras |
| `apps/web/src/components/editor/note-sheet.tsx` | montar a folha, o texto e a margem |
| `apps/web/src/components/editor/pending-question-card.tsx` | mostrar e revisar uma pergunta pendente |
| `apps/web/src/components/editor/material-panel.tsx` | abrir e fechar o painel que contém `SourcePanel` |

`NoteWorkspace` continua sendo responsável pela nota, pelo salvamento, pelas perguntas, pela fonte e pelo modo. `SourcePanel` mantém as ações da fonte. O estado e as ações de revisão das perguntas pendentes ficam em um só lugar, sem duplicar chamadas à API. Os textos da interface ficam em `messages/pt-br.ts`, e o código não leva comentários.

## Acessibilidade e movimento

- Todos os controles funcionam pelo teclado, com foco visível e nomes claros.
- As áreas de toque têm pelo menos 44 px no celular.
- Abrir ou fechar uma área não deixa o foco em um elemento escondido.
- A ordem do foco segue a ordem da tela, sem `tabindex` positivo.
- Com zoom de 200%, o conteúdo continua disponível sem rolagem horizontal na página. Blocos de código podem rolar por conta própria.
- As transições usam os tokens de movimento. Com "reduzir movimento", elas são instantâneas.
- O contraste é conferido nos temas claro e escuro.

## Segurança e observabilidade

- A única mudança na API é `noteCount`. O total considera só notas ativas de cadernos da própria pessoa e tem um teste de acesso indevido.
- O material e as perguntas continuam sendo mostrados pelos componentes seguros atuais, sem HTML novo.
- Texto, seleção, posições e preferências não vão para logs.
- Não há chamada externa, job, segredo ou porta nova, então nenhum span novo é necessário.

## Testes

### Funções e API

- Cartões sem sobreposição, com a mesma posição, alturas diferentes e espaço para a área geral.
- Preferências padrão, válidas, inválidas e de outra versão, inclusive com o armazenamento bloqueado.
- `noteCount` com mais de 100 notas, notas apagadas, caderno vazio e cadernos de outra pessoa.

### Front

- As combinações de barra lateral, margem e largura do texto, uma opção sem mudar as outras.
- Fechar a margem ou o material sem perder texto, respostas, sugestões ou envios.
- Abrir o painel de material sem chamar `onOpenMaterial` nem mudar a origem dos blocos.
- Trechos repetidos, editados, removidos ou sem posição. Medir não muda o documento nem dispara salvamento.
- "Virar pergunta" com a margem fechada, inclusive a partir do material.
- As duas barras de formatação com o mesmo resultado para lacunas e perguntas.
- Topo disponível ao trocar de nota, carregar, criar um caderno e abrir um caderno vazio.

### E2E e verificação visual

Os testes E2E usam o build de produção:

- fechar e abrir as laterais, recarregar a página e manter as escolhas;
- com a janela em 1222 px, fechar as duas laterais e confirmar que o texto está centralizado. Conferir os limites de 680 e 900 px;
- editar texto perto de várias perguntas e confirmar que elas acompanham o trecho, sem cobrir umas às outras;
- estudar com a margem fechada, abri-la e responder sem perder a resposta ao fechar de novo;
- escrever de memória com o painel aberto, abrir o material e conferir a origem antes e depois;
- usar só o teclado, incluindo a ordem do foco e a tecla Esc;
- buscar e abrir uma nota pela barra lateral.

A comparação visual com o protótipo aprovado usa larguras de 390, 768, 1024, 1222 e 1440 px, nos temas claro e escuro. Ela também inclui zoom de 200%, "reduzir movimento", imagens e blocos de código longos. As diferenças encontradas são corrigidas ou registradas para a Mari decidir. O protótipo original continua sendo a referência do que não mudou.

Uma nota longa com 50 perguntas também é testada. Digitar não pode causar cálculos em sequência nem atraso perceptível. O PR registra o resultado do profiler e o ambiente usado.

## Documentação

A implementação atualiza:

- `docs/02-funcionalidades.md`: laterais, largura, alinhamento, margem no modo Estudar e diferença entre abrir o painel e abrir o material;
- `docs/03-jornada-e-telas.md`: topo, barra lateral e protótipo aprovado;
- `docs/07-design-system.md`: novos tokens e limite padrão de 680 px, com opção de 900 px;
- `docs/09-roadmap.md`: entrega do layout;
- `docs/decisoes/015-layout-do-editor.md`: decisões e mudança na regra de largura, também incluídas no índice.

O número 014 já está em uso por um arquivo local ainda sem commit. Antes de implementar, é preciso confirmar que o número 015 continua livre.

O design system Margem no Claude também precisa registrar a opção de 900 px e os tokens de largura. Essa publicação só é feita depois que a Mari autorizar. Os dois protótipos não são alterados durante a implementação.

## Entrega

O trabalho usa uma branch `epic/editor-layout`, criada da `main`. Cada issue usa uma branch criada da branch do épico:

1. **Base:** tokens, preferências e `noteCount`.
2. **Estrutura:** barra lateral, topo, folha e largura do texto.
3. **Barra de formatação:** comandos, lacunas e perguntas.
4. **Material:** painel e testes da origem do texto.
5. **Margem:** cartões, alinhamento e preservação dos dados.
6. **Fechamento:** E2E, acessibilidade, comparação visual, desempenho e docs.

As etapas ficam na branch do épico até o layout estar completo. Voltar para a versão anterior não exige mudança no banco. A preferência salva no navegador não afeta essa versão.

O épico de subnotas começa depois que este entrar na `main`. A revisão final usa `ai-forge-core-code-review`, seguindo os padrões do Margem. Commits, pushes, issues, PRs e mudanças no design system só são feitos depois que a Mari autorizar.

## Critérios de aceite

- [ ] A barra lateral e a margem fecham separadamente e sempre podem ser abertas de novo.
- [ ] Com as duas fechadas, o texto fica centralizado e respeita o limite de 680 ou 900 px.
- [ ] As escolhas continuam iguais depois de recarregar. Se o armazenamento falhar, o editor continua funcionando.
- [ ] Texto e margem formam uma única folha, como no protótipo aprovado.
- [ ] As perguntas acompanham os trechos, sem cobrir umas às outras nem mudar o espaço entre os parágrafos.
- [ ] Fechar a margem ou o painel de material não apaga o que a pessoa está fazendo.
- [ ] Só "Abrir o material" muda a origem do texto.
- [ ] Com a margem fechada, é possível entrar no modo Estudar e encontrar as perguntas pelo botão com o total.
- [ ] O total de cada caderno está correto mesmo com mais de 100 notas.
- [ ] O layout funciona no computador e no celular, nos dois temas, pelo teclado e com zoom de 200%.
- [ ] Testes, lint, typecheck, acessibilidade, desempenho e checklist de segurança estão concluídos.
