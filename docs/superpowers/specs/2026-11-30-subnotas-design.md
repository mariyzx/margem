# Subnotas: desenho

- **Data:** 2026-11-30
- **Status:** aprovada pela Mari
- **Protótipo:** https://claude.ai/artifact/TJ57FdFV4ANpds4wLjw5pw (privado; mostra como as subnotas funcionam com dados de exemplo)
- **Depende de:** [layout do editor](2026-11-30-layout-editor-design.md), que define a barra lateral, o topo e a folha. Se houver diferença visual entre os protótipos, vale o layout do editor

## Objetivo

Permitir que uma nota agrupe outras. No caderno System Design, a nota "Banco de dados" pode ter as subnotas "ACID" e "Locks".

Uma subnota é uma `Note` completa: tem editor, fonte, lacunas, perguntas e modo Estudar próprios. A nota-mãe também continua tendo texto.

## Decisões aprovadas

1. Só um nível: uma subnota não pode ter subnotas.
2. Dá para criar subnotas e mover notas existentes, sempre dentro do mesmo caderno.
3. Apagar a nota-mãe apaga as subnotas junto.
4. O botão direito e o toque longo abrem o menu do Margem nas notas da barra lateral. O botão "⋯" oferece as mesmas ações. O editor mantém o menu do navegador.
5. Se a subnota aberta for apagada sozinha, o app abre a nota-mãe.

## Fora do escopo

- Mais de um nível.
- Mover notas entre cadernos, arrastar e soltar ou escolher a ordem manualmente.
- Estudar a nota-mãe e as subnotas em uma única sessão.
- Restaurar notas apagadas.
- Mudar a revisão, a busca, o Estúdio ou a IA para usar a hierarquia. Cada subnota continua sendo tratada como uma nota comum.

## Alternativas descartadas

- **Modelo `Subnote`:** duplicaria os vínculos com perguntas, lacunas, busca e revisão. Mover uma nota exigiria trocar o `id` e migrar o histórico.
- **Links dentro do documento TipTap:** apagar um link no editor mudaria a organização, e seria difícil garantir a hierarquia no back.

## Dados

`Note` ganha:

- `parentId String?`;
- a relação consigo mesma `NoteSubnotes`, com os campos `parent` e `subnotes` e `onDelete: Cascade`;
- o índice `[parentId, deletedAt, updatedAt]`;
- o índice `[notebookId, parentId, deletedAt, updatedAt]`, para a lista de notas principais.

A migration só acrescenta estruturas. As notas existentes ficam com `parentId = null` e continuam direto no caderno.

O `Cascade` só vale quando a linha é realmente removida. Na exclusão normal, que preenche `deletedAt`, o service cuida das subnotas.

O banco garante que a nota-mãe existe. O service garante as outras regras:

- a nota-mãe está ativa, é da mesma pessoa e fica no mesmo caderno;
- a nota-mãe não é uma subnota;
- uma nota com subnotas ativas não pode virar subnota;
- uma nota não pode ser mãe de si mesma.

Subnotas contam no limite de notas por pessoa, como qualquer outra nota.

## Contratos

Em `packages/shared`:

| Contrato | Mudança |
| --- | --- |
| `noteSummarySchema` e `noteSchema` | ganham `parentId: string \| null` (padrão `null`) e `subnoteCount: number` inteiro e não negativo (padrão `0`) |
| `createNoteSchema` | ganha `parentId?: string`, sem aceitar texto vazio |
| `updateNoteSchema` | ganha `parentId?: string \| null`, sem aceitar texto vazio |
| `deleteNoteResponseSchema` | novo: `{ ok: true, deletedNoteIds: string[] }` |

Os valores padrão permitem que o novo front leia respostas antigas durante o deploy. `subnoteCount` conta só as subnotas ativas.

`NotebookDto.noteCount`, criado no épico do layout, continua contando **todas** as notas ativas do caderno, incluindo as subnotas. Criar uma nota soma um ao total. Apagar diminui a quantidade de `deletedNoteIds`, e mover não muda o total. Se a resposta da exclusão se perder e não houver `deletedNoteIds`, o app busca os cadernos de novo para atualizar o total.

## API

| Rota | Comportamento |
| --- | --- |
| `GET /notebooks` | `notes` traz só as notas principais ativas. O limite de 100 e `hasMoreNotes` consideram só essas notas |
| `GET /notebooks/:id/notes` | pagina só as notas principais ativas |
| `GET /notes/:id` | inclui `parentId` e `subnoteCount` |
| `GET /notes/:id/subnotes` | pagina as subnotas ativas com o mesmo formato, ordenação e limites de `GET /notebooks/:id/notes`. Confere o dono da nota-mãe antes de buscar |
| `POST /notes` | cria uma nota principal ou, com `parentId`, uma subnota |
| `PATCH /notes/:id` | sem `parentId`, não muda a hierarquia. Com um `id`, move para dentro dessa nota. Com `null`, move para o caderno |
| `DELETE /notes/:id` | apaga a nota e as subnotas ativas e devolve todos os ids apagados |

As rotas usam `RequirePolicy`, e o service confere o dono novamente. A nova rota usa a política `read` de `note`. As subnotas devolvidas também são filtradas por `authorId`, `notebookId` e `deletedAt: null`.

Uma única operação de `PATCH` pode mover a nota e alterar outros campos. Se alguma regra falhar, nada é salvo. Mover para o lugar atual é aceito e não gera o registro `note.moved`.

### Erros

| Situação | Resposta |
| --- | --- |
| A nota ou a nota-mãe não existe, foi apagada ou é de outra pessoa | `404` |
| A nota-mãe fica em outro caderno | `404` |
| A nota-mãe escolhida já é uma subnota | `409` |
| A nota a mover tem subnotas ativas | `409` |
| A nota-mãe escolhida é a própria nota | `409` |
| O formato dos dados é inválido | `400` |

O acesso e o caderno são conferidos antes das regras que geram `409`. Assim, um `409` nunca revela uma nota de outra pessoa.

## Transações e simultaneidade

Um helper compartilhado, usado só dentro de uma transação, bloqueia a linha do caderno com `SELECT … FOR UPDATE`. A consulta usa parâmetros do Prisma e nunca monta SQL juntando textos.

Criar qualquer nota, mover e apagar seguem esta ordem:

1. Para mover ou apagar, buscar o `notebookId` da nota e conferir o acesso. Para criar, usar o `notebookId` recebido.
2. Abrir a transação e bloquear o caderno.
3. Depois do bloqueio, buscar de novo o caderno, a nota e a nota-mãe, quando houver.
4. Conferir se estão ativos, quem é o dono e as regras da hierarquia.
5. Salvar as mudanças e o registro de auditoria.

A validação fica depois do bloqueio porque, em `READ COMMITTED`, cada consulta vê os dados já confirmados quando ela começa. Com isso:

- dois movimentos cruzados não criam dois níveis;
- uma subnota não é criada em uma nota que está sendo apagada;
- uma nota não fica ativa em um caderno que está sendo apagado. `NotebooksService.remove` atualiza a linha do caderno antes das notas e, por isso, usa o mesmo bloqueio.

Um `PATCH` sem `parentId` não bloqueia o caderno.

`SourcesService.remove` também passa a bloquear o caderno antes de mudar a fonte e as notas. Hoje, apagar uma nota altera a nota e depois a fonte, enquanto apagar uma fonte faz o contrário. Se as duas ações acontecerem juntas, pode haver um deadlock. O risco já existe, mas apagar várias notas de uma vez aumenta essa chance.

## Exclusão

Na transação, depois de bloquear o caderno:

1. buscar a nota e as subnotas ativas, com `id` e `sourceId`;
2. preencher o mesmo `deletedAt` em todas;
3. reunir, sem repetir, as fontes ligadas a elas;
4. apagar, com `deletedAt`, as fontes que não têm mais nenhuma nota ativa;
5. registrar `note.deleted` com `noteId`, `deletedNoteIds` e `deletedCount`;
6. devolver `deletedNoteIds`.

As fontes só são conferidas depois que todas as notas são marcadas como apagadas. Assim, a ordem não afeta fontes compartilhadas.

O histórico de revisão é mantido. As consultas atuais da revisão, da busca por título e das notas do Estúdio já filtram `deletedAt`. Testes de regressão vão confirmar que nenhuma subnota apagada aparece nessas áreas. A exclusão de arquivos no armazenamento não muda.

## Interface

### Estado e carregamento

O estado da árvore sai de `page.tsx` e vai para `apps/web/src/lib/use-note-tree.ts`. Para cada caderno, ele guarda as notas principais e o cursor. Para cada nota expandida, guarda as subnotas, o cursor, o carregamento e o erro. `page.tsx` continua cuidando da nota aberta e da navegação.

- O cursor fica separado da lista exibida. O primeiro é o último `id` recebido em `GET /notebooks`; os seguintes vêm de `nextCursor`. Uma nota criada ou fixada na tela nunca vira cursor.
- As subnotas são buscadas quando a nota é expandida. A lista tem "Carregar mais" e "Tentar de novo".
- Respostas antigas são ignoradas se já houver uma busca mais recente para a mesma lista.
- Depois de mover ou apagar, o app busca de novo a primeira página das listas afetadas e reinicia os cursores. Se essa busca falhar, a mudança confirmada continua na tela, e a lista oferece "Tentar de novo".
- Ao criar, mover, apagar ou renomear, o app atualiza os títulos, o total de subnotas e o caminho no topo.

### Link direto

`?note=` passa a buscar a nota pelo `id`, em vez de procurá-la nas listas carregadas. O app usa o `notebookId` da resposta para selecionar o caderno. Se a nota for uma subnota, ele também expande a nota-mãe.

Se a nota-mãe ainda não estiver na lista, o app a busca por `id` e a fixa no fim da lista. Quando ela chegar pela paginação, aparece só uma vez. Se a nota do link retornar `404`, o app abre a primeira nota principal, como hoje. Outros erros mostram um aviso com a opção de tentar de novo.

### Barra lateral

A árvore usa a barra lateral definida no layout do editor. Abrir uma nota por link direto, pela busca ou pelo caminho no topo não abre a barra se ela estiver fechada. A nota-mãe fica expandida para quando a pessoa abrir a barra.

- Clicar no nome abre a nota. A seta só aparece se houver subnotas e fica em um botão separado, com `aria-expanded` e `aria-controls`.
- O "⋯" substitui a lixeira. No computador, aparece ao passar o mouse ou focar a nota. Em telas de toque, fica sempre visível.
- Botão direito, toque longo, Shift+F10 e a tecla de menu abrem o Context Menu. O "⋯" abre o Dropdown Menu. Os dois usam a mesma lista de ações.
- O toque longo usa o tempo padrão do Radix. Rolar a lista cancela o toque, e soltar o dedo depois que o menu abre não abre a nota.
- No celular, abrir ou criar uma nota fecha a barra lateral.

| Ação | Nota principal | Subnota |
| --- | --- | --- |
| Abrir | sim | sim |
| Nova subnota | sim | não |
| Mover para… | só se não tiver subnotas | sim |
| Apagar… | sim | sim |

### Página da nota

- Em uma subnota, o topo do editor mostra "Caderno / Nota-mãe / Subnota". O nome da nota-mãe é um botão que abre essa nota. Os nomes longos seguem as regras do topo.
- Em uma nota principal, a seção "Subnotas" fica abaixo do editor, na coluna do texto. Ela segue o limite de 680 ou 900 px e não entra no cálculo da posição dos trechos. A margem continua ao lado.
- A seção "Subnotas" também permite criar e abrir subnotas com a barra lateral fechada. Essa seção tem a lista, "Nova subnota", o estado vazio, "Carregar mais" e "Tentar de novo".
- A seção não faz parte do documento TipTap e some no modo Estudar, para os títulos não entregarem respostas.
- "Nova subnota" cria e abre uma nota vazia, com o foco no título. A fonte e o texto da nota-mãe não são copiados.

### Mover

A janela "Mover para…" lista as notas principais do caderno em páginas, menos a própria nota. Para subnotas, inclui "Direto no caderno". O lugar atual aparece marcado como "Lugar atual" e não pode ser escolhido. Se não houver outro lugar, a janela explica o motivo.

O botão "Mover nota" só funciona depois que a pessoa escolhe um lugar. A árvore muda quando a API confirma. Se houver erro, a janela continua aberta, mostra uma mensagem e mantém a escolha.

Se a nota movida estiver aberta, o app atualiza só `parentId` e `updatedAt`. O título e o texto que estão na tela não são trocados pelos da resposta. Como o `id` não muda, o editor não recarrega.

### Apagar

A janela de confirmação fica no centro e busca a nota de novo quando abre, para mostrar o total atual:

- sem subnotas: "Apagar Cache?";
- com uma: "Apagar Banco de dados e a subnota?";
- com mais de uma: "Apagar Banco de dados e as 2 subnotas?".

O texto avisa que as perguntas saem da revisão e sempre inclui: "Fontes que não estiverem em outra nota também serão apagadas." O botão fica desativado durante a busca ou se ela falhar. Em caso de erro, a janela oferece "Tentar de novo".

O total mostra a situação no momento em que a janela abre. Se outra aba criar uma subnota antes da confirmação, ela também será apagada. Esta versão não pede uma segunda confirmação nesse caso.

Os textos de notas que hoje usam "Excluir" passam a usar "Apagar", para a ação ter o mesmo nome em todo o fluxo.

### Salvamento durante a exclusão

Hoje, `deletedNoteIdsRef` evita salvar uma nota já apagada, mas só guarda o `id` da nota apagada diretamente. Ele não cobre subnotas nem um salvamento que já começou. O novo fluxo funciona assim:

1. Antes do `DELETE`, o app pausa novos salvamentos da nota e das subnotas dela. Para a nota aberta, usa `parentId` para saber se ela será apagada. As edições continuam na memória, e a mais recente substitui as anteriores.
2. Se um salvamento já em andamento falhar, o app espera o resultado da exclusão antes de mostrar o erro.
3. Se a exclusão funcionar, o app inclui todos os `deletedNoteIds` em `deletedNoteIdsRef` antes de mudar de nota. Depois, descarta os salvamentos pendentes e ignora os erros dessas notas.
4. Se a exclusão falhar, a nota continua aberta. O app volta a salvar a versão mais recente, inclusive se um salvamento falhou durante a espera.

Uma falha de rede não confirma se a exclusão aconteceu. Nesse caso, antes de voltar a salvar, o app busca a nota. Um `404` conta como exclusão confirmada. Como não há `deletedNoteIds` nessa situação, o app trata a nota aberta como apagada se ela for a nota da exclusão ou uma subnota dela. Depois, recarrega a lista. Se a busca também falhar, o texto fica na memória, o salvamento continua pausado, e o app oferece "Tentar de novo".

### Próxima nota

- Se a subnota aberta for apagada sozinha, abre a nota-mãe.
- Se a nota principal aberta for apagada, abre a próxima da lista carregada. Se não houver, abre a anterior.
- Se uma subnota aberta for apagada junto com a nota-mãe, vale a mesma regra, a partir da posição da nota-mãe.
- Se a lista carregada ficar vazia, o app busca a primeira página de novo. O caderno só aparece vazio se essa página também vier vazia.
- Se a nota apagada não estiver aberta, a nota atual continua na tela.

### Componentes

`packages/ui` ganha `ContextMenu`, `DropdownMenu`, `Dialog` e `AlertDialog`, feitos com Radix e os tokens do Margem. São dependências gratuitas e já previstas na ADR-011.

| Arquivo em `apps/web/src/components` | Responsabilidade |
| --- | --- |
| `note-tree-item.tsx` | mostrar uma nota, a seta e os menus |
| `note-actions.ts` | definir as ações disponíveis para cada nota |
| `move-note-dialog.tsx` | escolher o novo lugar |
| `delete-note-dialog.tsx` | buscar o total e confirmar a exclusão |
| `subnotes-section.tsx` | listar e criar subnotas na página da nota |

Os textos ficam em `messages/pt-br.ts`. O código não leva comentários.

### Acessibilidade

- Tudo funciona pelo teclado, com foco visível. No celular, as áreas de toque têm pelo menos 44 px.
- Ao fechar um menu ou uma janela, o foco volta para o controle que o abriu. Se ele não existir mais ou estiver escondido, vai para a nota aberta na barra lateral ou para o botão de criar nota. Se a barra estiver fechada, vai para "Cadernos". No celular, vai para o botão do menu.
- Depois de criar uma nota, o foco vai para o título. Os avisos de sucesso usam `role="status"`, e os erros usam `role="alert"`.
- As animações respeitam "reduzir movimento".

## Segurança e observabilidade

- O acesso é conferido no back em todas as operações, inclusive o da nota-mãe. Outra pessoa recebe `404`.
- `parentId` é validado com Zod. Títulos são mostrados como texto, nunca como HTML.
- `note.moved` registra `noteId`, `fromParentId` e `toParentId`. `note.created` passa a incluir `parentId`.
- Os logs usam o logger do projeto, só com ids e totais. Eles nunca incluem título ou texto.
- Não há chamada externa, job, segredo ou porta nova, então nenhum span novo é necessário.
- O PR recebe o rótulo `security-review` e passa por revisão humana, porque muda regras de acesso às notas.

## Testes

### Contratos e API

- Valores padrão, formatos inválidos e a diferença entre `parentId` ausente, `null` e preenchido.
- Criar, listar, mover e apagar, incluindo todos os casos de `404` e `409`.
- Acesso indevido em cada rota, tanto pela nota quanto pela nota-mãe.
- Salvar título ou texto sem mudar a hierarquia. Se um `PATCH` com movimento inválido também tiver texto, nada é salvo.
- Listas com mais de 100 notas, paginação de notas principais e subnotas e `subnoteCount` sem notas apagadas.
- Fontes usadas só pelas notas apagadas, compartilhadas entre elas ou usadas por outra nota ativa.
- Se uma etapa da exclusão falhar, nenhuma mudança é salva.
- Notas apagadas fora da revisão, da busca e do Estúdio, com o histórico preservado.

### PostgreSQL real

Estes testes usam conexões separadas, porque mocks não testam bloqueios. Cada cenário controla a ordem das operações, sem depender de esperas fixas:

- dois movimentos cruzados;
- criar uma subnota enquanto a nota-mãe é apagada;
- mover uma nota para dentro de outra que está sendo apagada;
- criar uma nota enquanto o caderno é apagado;
- apagar uma nota e sua fonte ao mesmo tempo, sem deadlock.

### Front

- Ações de cada tipo de nota e o mesmo conteúdo nos dois menus.
- Cursor com notas criadas ou fixadas, sem pular nem repetir notas.
- Respostas fora de ordem, erros e novas tentativas.
- Mover a nota aberta sem perder texto ainda não salvo.
- Salvamento pendente ou em andamento durante uma exclusão que funciona, falha ou perde a conexão.

### E2E e aparelhos reais

Os testes E2E usam o build de produção:

- criar uma subnota e abri-la por `?note=`, inclusive quando a nota-mãe não está na primeira página;
- mover uma nota para dentro de outra e de volta para o caderno;
- apagar a nota-mãe com a subnota aberta e texto ainda não salvo;
- apagar só a subnota e voltar para a nota-mãe;
- ver erros ao carregar, mover e apagar;
- usar o botão direito, o "⋯", só o teclado e a tela de celular;
- esconder a lista de subnotas no modo Estudar.

Os testes E2E que já usam a lixeira passam a usar o novo menu. Toque longo, rolagem e seleção de texto também são testados à mão em um iPhone e um Android reais. A emulação não substitui esse teste.

## Documentação

A implementação atualiza:

- `docs/02-funcionalidades.md`: comportamento e critérios de aceite;
- `docs/03-jornada-e-telas.md`: navegação e telas;
- `docs/05-modelo-de-dados.md`: `parentId` e regras de integridade;
- `docs/07-design-system.md`: novos componentes e menus;
- `docs/09-roadmap.md`: entrega das subnotas;
- `docs/glossario.md`: "Nota-mãe" (`parent note`) e "Subnota" (`subnote`);
- `docs/decisoes/016-subnotas-um-nivel.md`: a nova decisão, também incluída no índice. O número 014 já está em uso por um arquivo local ainda sem commit, e o 015 fica para o layout do editor. Antes de implementar, é preciso confirmar que o 016 continua livre.

## Entrega

O trabalho começa depois que o layout do editor entrar na `main`. Ele usa uma branch `epic/subnotes`, criada dessa versão da `main`, e não a atual `epic/ai-providers`. Cada issue usa uma branch criada da branch do épico. A ordem é:

1. **Dados e contratos:** migration, schemas e testes, sem mudar as listas.
2. **API:** bloqueio, criar, mover, listar e apagar, com testes de acesso e simultaneidade.
3. **Componentes:** menus e janelas em `packages/ui`.
4. **Árvore e página da nota:** estado, cursores, link direto, barra lateral e seção Subnotas.
5. **Mover e apagar:** janelas, controle do salvamento e escolha da próxima nota.
6. **Fechamento:** E2E, aparelhos reais, acessibilidade, docs e revisões.

As etapas ficam na branch do épico até que tudo esteja pronto. A API nova não vai para produção antes da interface, porque o front atual não mostraria as subnotas. A migration roda antes da nova API.

Se for preciso voltar o código, a migration continua no banco e os dados são preservados. A API antiga mostra as subnotas como notas comuns. Porém, nessa versão, apagar a nota-mãe não apaga as subnotas e pode deixá-las ligadas a uma nota apagada. Antes de publicar a nova versão outra vez, é preciso procurar esses casos e decidir com a Mari como corrigi-los.

Ao final, a revisão usa `ai-forge-core-code-review`, seguindo os padrões do Margem. Commits, pushes, issues e PRs só são feitos depois que a Mari autorizar.

## Critérios de aceite

- [ ] Dá para criar subnotas e mover notas existentes sem perder perguntas nem histórico.
- [ ] A API impede mais de um nível, inclusive com ações simultâneas.
- [ ] Outra pessoa não consegue ver, usar como nota-mãe, mover nem apagar a nota.
- [ ] As listas e os links diretos funcionam mesmo quando a nota-mãe não está na primeira página.
- [ ] A confirmação mostra quantas subnotas existem no momento em que a janela abre. Apagar uma nota-mãe apaga tudo em uma única transação.
- [ ] Uma fonte usada por outra nota ativa não é apagada.
- [ ] Mover uma nota ou ter uma falha ao apagar não causa perda do texto que está sendo escrito.
- [ ] Botão direito, toque longo, "⋯" e teclado dão acesso às mesmas ações.
- [ ] A lista de subnotas não aparece no modo Estudar.
- [ ] Testes, lint, typecheck, acessibilidade e checklist de segurança estão concluídos.
