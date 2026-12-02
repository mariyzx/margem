# Barra de cadernos em todas as telas: desenho

- **Data:** 2026-12-01
- **Status:** aprovada pela Mari
- **Protótipo aprovado:** https://claude.ai/artifact/5tF4LDbSsRm49F9pJaudzQ (privado, versão 4)
- **Base:** [spec do layout do editor](2026-11-30-layout-editor-design.md) e ADR-017
- **Ordem:** antes do PR do layout e da [spec de subnotas](2026-11-30-subnotas-design.md)

## Ajuste feito durante a implementação

Este ajuste foi feito depois da aprovação da spec, para evitar perda de texto. **Em 2026-12-01, Mari confirmou os endereços com `#`.** A verificação de login ainda precisa da revisão de uma pessoa antes do merge.

- **Os endereços das notas usam `#`:** onde a spec diz `/?note=<id>` ou `/?notebook=<id>`, vale `/#note=<id>` ou `/#notebook=<id>`. A ordem e o comportamento continuam iguais. Com `?`, usar Voltar depois de recarregar a página fazia o Next pedir dados ao servidor. Se esse pedido falhasse, o Next recarregava a página inteira, e o texto ainda não salvo podia se perder. Nos testes no Chromium, com `#`, Voltar e Avançar não fizeram esse pedido, e o editor continuou aberto. O que vem depois de `#` não vai para o servidor.
- **Trocar de nota dentro de `/`** usa o histórico do navegador, e não o roteador do Next. Endereços antigos com `?` são convertidos antes de uma nota abrir, depois dos salvamentos já iniciados na aba.
- **A cada visita à tela `/`,** a nota só abre depois da verificação de login. Assim, uma verificação lenta não fecha um editor em uso. Isso também precisa da revisão de uma pessoa antes do merge.
- **Risco que continua:** links para outras telas, e Voltar ou Avançar até elas, ainda podem recarregar a página se o servidor falhar ou se houver uma versão nova do app. Esse risco já existia, mas, com a barra, fica mais fácil sair para outra tela.

## Objetivo

Ao sair de uma nota para o Estúdio, a Revisão do dia ou o Assistente de IA, a barra de cadernos some. A pessoa se sente perdida e precisa procurar como voltar. Com esta mudança, a barra continua na tela e só o conteúdo muda.

## Decisões

1. A nota, o Estúdio, a Revisão do dia e o Assistente de IA usam a mesma barra.
2. O Estúdio é um item único da barra, entre a Revisão e o Assistente, com o nome do caderno embaixo. Ele não fica dentro de cada caderno.
3. A barra destaca a tela aberta. Fora da nota, a última nota aberta mostra "Você estava aqui".
4. Clicar nessa nota ou no logo volta para a mesma nota e o mesmo ponto do texto.
5. O "← Voltar" e o logo do topo saem dessas telas. O logo fica só na barra.
6. No Estúdio, o título "Material do caderno" fica acima das três abas.
7. No celular, a barra é um menu, que fecha quando a pessoa escolhe uma nota ou uma tela.

## Fora do escopo

- Trocar o caderno do Estúdio sem abrir uma nota dele.
- Guardar a última nota ou o ponto do texto depois de recarregar ou fechar a aba, ou sincronizar isso entre aparelhos.
- Guardar o que hoje fica só na memória do Estúdio, da Revisão e do Assistente. Veja "Sair de uma tela".
- Corrigir os outros casos de perda de texto que já existiam: falha no último salvamento, salvamentos fora de ordem, fechar a aba ou sair da conta antes de salvar e editar em duas abas.
- Mudar a API, o banco, a autenticação, as regras de estudo ou os recursos de IA.

## Telas e rotas

| Tela | Endereço | Barra |
| --- | --- | --- |
| Nota e cadernos | `/` | sim |
| Estúdio | `/estudio/[notebookId]` | sim |
| Revisão do dia | `/revisar` | sim |
| Assistente de IA | `/configuracoes/ia` | sim |
| Fim da conexão com o OpenRouter | `/configuracoes/ia/openrouter` | não |
| Entrada | `/entrar` e `/entrar/verificar` | não |

As quatro telas com barra vão para o grupo de rotas `app/(app)/`, que tem um layout compartilhado. O grupo não muda os endereços. A tela do OpenRouter continua fora dele: ela só conclui a conexão e abre o Assistente.

O Next mantém esse layout montado quando a pessoa vai de uma dessas telas para outra. Por isso, a barra não recarrega, não repete a animação de abertura e mantém a rolagem, a busca e os cadernos abertos.

## Barra

- A ordem continua a mesma: logo e "«"; busca; Revisão do dia, Estúdio do caderno e Assistente de IA; cadernos; conta, tema e saída.
- A tela aberta usa `aria-current="page"` e o fundo `selected`. Na tela de nota, o destaque fica na nota.
- "Você estava aqui" é um texto visível abaixo do título da nota e faz parte do nome acessível do item. Ele some se a nota for apagada.
- O item do Estúdio só aparece quando há um caderno atual, como hoje.
- **Caderno atual:** é o último que a pessoa abriu nesta aba, por uma nota, um caderno vazio, um caderno novo ou o Estúdio. Se nenhum foi aberto, ou se ele não existir mais, é o primeiro da lista. A busca e o item do Estúdio usam esse caderno. Ele pode ser diferente do caderno da última nota, por exemplo, depois de abrir um caderno vazio. Mesmo assim, o logo e "Você estava aqui" continuam levando à última nota.
- Clicar no nome de um caderno com notas continua só abrindo ou fechando a lista. Um caderno vazio abre em `/?notebook=<id>`.
- Buscar, criar uma nota ou um caderno e apagar uma nota funcionam em todas as telas:
  - escolher um resultado ou criar uma nota abre a nota;
  - "Novo caderno" abre o formulário na tela dos cadernos, e cancelar mantém a nota e o texto mais recente, como hoje;
  - apagar a última nota aberta a partir de outra tela não muda de tela. A referência a ela e seu ponto do texto são descartados;
  - na tela de nota, apagar a nota aberta abre a próxima, como hoje.
- A preferência de barra aberta ou fechada é a mesma em todas as telas, em `margem:editor-layout`. O formato não muda.
- O botão "Cadernos" aparece no topo de todas as telas quando a barra está fechada. No celular, o botão do menu também aparece em todas.

## Topo e conteúdo

O layout compartilhado cuida da área do topo. Cada tela coloca nela o próprio contexto, por um portal, como `NoteWorkspace` já faz:

| Tela | Topo |
| --- | --- |
| Nota | caderno, nota, salvamento e controles, como hoje |
| Estúdio | `Caderno / Estúdio`; abaixo de 640 px, só "Estúdio" aparece, e o caderno continua disponível para leitores de tela |
| Revisão | "Revisão do dia" |
| Assistente | "Assistente de IA" |

O topo é fixo. Cada tela tem um `main` e só um `h1`.

- **Estúdio:** "Material do caderno" é o `h1`, acima das abas. Os títulos próprios de cada aba viram `h2`, e o texto da visão geral não repete o título. As abas ficam fixas abaixo do topo, sem cobrir o conteúdo, e continuam com teclado e animação como hoje. A explicação de cada aba sai, como no protótipo.
- **Revisão:** "Revisão do dia" passa a usar o tamanho de título das outras telas. O botão "Voltar aos cadernos" da tela vazia continua e abre a última nota.
- **Assistente:** continua com o mesmo conteúdo e a mesma largura.
- As larguras máximas atuais do conteúdo continuam, agora centralizadas no espaço ao lado da barra. Se faltar espaço, o conteúdo diminui, sem rolagem horizontal na página.
- Se o Estúdio falhar ou o caderno não existir, a mensagem aparece ao lado da barra. "Tentar de novo" continua no caso de falha. Para um caderno que não existe, "Voltar aos cadernos" abre a última nota. O botão "Voltar aos cadernos" que tinha sido incluído no caso de falha sai.

## Qual nota abrir

Com o layout sempre montado, ler o endereço só no carregamento faria "Ver na nota" parar de funcionar. Na tela `/`, o endereço decide o que abrir:

1. **`/?note=<id>`** abre essa nota, mesmo que ela não esteja entre as 100 mais recentes carregadas na barra. A API continua conferindo se a pessoa tem acesso. O `notebookId` da resposta define o caderno.
2. **`/?notebook=<id>`** seleciona esse caderno e abre sua primeira nota. Se ele estiver vazio, mostra a tela de caderno vazio. Se não existir, aplica a regra 3.
3. **`/`** abre a última nota desta aba. Se não houver, abre a primeira nota do primeiro caderno ou, sem notas nele, a tela vazia atual.

- Se os dois parâmetros estiverem presentes, `note` vale primeiro.
- Escolher uma nota na barra ou na busca, criar uma nota ou usar "Ver na nota" leva para `/?note=<id>`. Isso também faz o botão Voltar do navegador e a recarga da página abrirem a nota certa.
- Nas regras 2 e 3, quando uma nota é aberta, o app troca o endereço por `/?note=<id>` sem criar uma entrada no histórico.
- Se a API responder 404, o app avisa que a nota não foi encontrada, descarta essa referência e aplica a regra 3, sem tentar a mesma nota de novo. O aviso é igual para uma nota apagada e para uma nota de outra pessoa.
- Em outra falha, a nota que já estava aberta continua na tela, com um aviso. Se não houver nota aberta, aparecem o aviso e "Tentar de novo". Nenhum caso deixa a tela carregando sem fim.
- Se a pessoa escolher outra nota ou tela antes de a resposta chegar, a resposta antiga é ignorada. Ela não abre a nota, não muda o endereço nem tira a pessoa da tela atual.
- Os endereços usam só os ids que já existem, sem título nem texto da nota.

## Salvamento ao trocar de tela

**Nenhuma troca de tela pode perder texto nem abrir uma versão mais antiga do que um salvamento já iniciado nesta aba.**

- O layout compartilhado guarda a pessoa, os cadernos, a última nota e o registro de salvamentos (`noteSaves`). `NoteWorkspace` continua cuidando do texto pendente, do salvamento automático e da nova tentativa.
- Ao sair da nota, `NoteWorkspace` continua iniciando o salvamento pendente em `useLayoutEffect`, antes que outra leitura da nota possa terminar.
- Ao sair da tela `/`, o layout guarda só o id e o caderno da nota, sem o documento. Ao voltar, espera os salvamentos da nota, busca a versão da API e busca de novo se outro salvamento começar nesse tempo. **O editor nunca é montado com um documento antigo da memória.** Até lá, a tela mostra o skeleton.
- Uma resposta de salvamento que chegar em outra tela pode atualizar o título na barra. Ela não abre a nota, não muda a tela e não serve para montar o editor.
- As requisições de material que terminarem em outra tela continuam enviando só o que mudou, como hoje.
- Um erro de salvamento aparece em qualquer tela com barra, porque o aviso fica no layout. O último salvamento ao sair continua sem nova tentativa depois que a nota desmonta, como hoje.
- Criar uma nota ou um caderno cancela uma abertura pendente, como hoje.

## Ponto do texto

- O app guarda a rolagem por nota só na memória, pelo id. Ela é registrada quando a pessoa vai para outra nota ou tela, antes de a nota sair.
- Ao abrir de novo uma nota por qualquer caminho, inclusive o botão Voltar do navegador, o app volta a essa posição depois que o editor e as fontes estão prontos. Se a nota tiver ficado menor, vai até o fim dela.
- Se a pessoa rolar ou começar a digitar antes disso, o app não mexe na rolagem.
- O cursor não é restaurado. O documento, a origem e as âncoras não mudam.
- Uma nota nova começa no topo, assim como as outras telas abertas pela barra.

## Sair de uma tela

Como a barra facilita sair sem querer, a spec deixa claro o que é mantido:

| Tela | Mantido | Perdido ao sair, como hoje |
| --- | --- | --- |
| Nota | texto, se o salvamento funcionar, e ponto do texto | rascunho de pergunta, respostas do modo Estudar e formulários de material |
| Estúdio | práticas criadas e avaliações já enviadas | aba, leitura, respostas digitadas e sessão em andamento |
| Revisão | avaliações já enviadas | resposta aberta do cartão atual |
| Assistente | opções já salvas | chave digitada e ainda não salva |

Uma chave de IA não salva nunca é guardada ao trocar de tela. Abrir ou fechar a barra não desmonta a tela e não apaga nada.

## Entrada e conta

- O layout carrega a pessoa e os cadernos antes de mostrar a barra. Ele não espera a nota para mostrar a tela.
- Sem login, o app vai para `/entrar`, como hoje. Cada tela mantém a verificação atual ao abrir. O layout também confere o usuário antes de mostrar qualquer uma das quatro telas. Sem sessão, ou com resposta 401, o app vai para `/entrar`. **Decisão de Mari em 2026-12-01:** se essa verificação falhar por rede ou erro do servidor, o layout mostra o erro com "Tentar de novo", em vez de ir para `/entrar`. O layout não muda sessão, cookies, permissões nem rotas da API, que continua conferindo o acesso em cada chamada.
- Se os cadernos não carregarem por outro motivo, a tela mostra um erro com "Tentar de novo", em vez de tratar a falha como sessão encerrada.
- Sair da conta desmonta o layout e apaga da memória a pessoa, os cadernos, a última nota e as rolagens. `noteSaves` pode manter ids de notas e promises sem conteúdo, como hoje. Outra conta na mesma aba não vê dados da anterior.

## Celular, foco e movimento

- Abaixo de 768 px, a barra abre por cima da tela, com fundo escurecido. Tocar nesse fundo, no X ou em uma nota ou tela fecha o menu. Esc também fecha, a menos que feche antes um item aberto dentro dele.
- Enquanto o menu está aberto, o conteúdo recebe `inert`, e o foco fica dentro do menu. Se a pessoa fechar o menu sem trocar de tela, o foco volta para o botão que o abriu.
- Ao trocar de tela ou nota pela barra, o foco vai para o `h1` da tela ou para o título da nota, sem rolar a página e sem abrir o teclado do celular. Para isso, a nota tem um `h1` com o título, acessível ao foco por código e aos leitores de tela. O campo do título continua editável.
- O título da janela mostra a tela aberta, para o Next anunciar a mudança aos leitores de tela.
- Só o conteúdo entra com animação, em `--dur-slow`. A barra não se move ao trocar de tela. Dentro da tela `/`, a troca de nota continua como no ADR-017.
- Com movimento reduzido, tudo muda na hora.
- Links e botões têm foco visível e pelo menos 44 px de altura no celular. As telas são links de verdade e podem ser abertas em outra aba.

## Organização do código

| Arquivo | Responsabilidade |
| --- | --- |
| `apps/web/src/app/(app)/layout.tsx` | aplicar o layout compartilhado às quatro telas |
| `apps/web/src/app/(app)/…/page.tsx` | mostrar o conteúdo de cada tela, sem recriar a barra |
| `apps/web/src/components/app-shell.tsx` | montar a barra, o topo, o menu do celular, os avisos e as áreas dos portais |
| `apps/web/src/components/screen-title.tsx` | colocar o contexto da tela no topo |
| `apps/web/src/lib/use-workspace.tsx` | guardar e atualizar a pessoa, os cadernos e a última nota; abrir, criar, salvar e apagar notas |
| `apps/web/src/lib/note-address.ts` | ler e montar os endereços de nota e caderno, sem acessar a tela |
| `apps/web/src/lib/note-scroll.ts` | guardar a rolagem por nota na memória e restaurá-la |

- `useWorkspace` é um contexto do React criado no layout. As telas usam suas ações e não fazem uma cópia da lista de cadernos.
- A tela `/` lê o endereço em `window.location.hash` ao abrir e acompanha `popstate` e `hashchange`. Ela não usa `useSearchParams` nem `Suspense`.
- `NotebookSidebar` recebe a tela aberta, o caderno atual e a última nota. A lógica que abre notas fica fora dela.
- `NoteWorkspace` mantém suas responsabilidades. Só muda o que for preciso para o `h1` e a rolagem.
- `back-home.tsx` e seu teste são removidos, junto com os textos que ficarem sem uso. A correção do botão de tema (`shrink-0`) continua.
- Não há biblioteca nova. Os textos ficam em `messages/pt-br.ts`, e o código não ganha comentários novos.

## Segurança e observabilidade

- Não há endpoint, permissão, migration, segredo, job ou chamada externa nova. Por isso, não é preciso criar spans.
- Um id no endereço não dá acesso a nada. Como a API não muda, os testes atuais de acesso indevido continuam valendo. O front tem um teste em que uma nota responde 404.
- Títulos, textos, ids e rolagens não vão para logs nem para o armazenamento do navegador. Os ids aparecem no endereço, como já acontece com `?note=`.
- A verificação de login do layout é revisada por uma pessoa antes do merge, como pede o `AGENTS.md` para mudanças ligadas à autenticação.

## Testes

Os testes de navegação e salvamento são escritos antes da mudança. Cada um precisa falhar pelo motivo esperado ou ser identificado como proteção de algo que já funciona.

### Funções e componentes

- Endereços: só `note`, só `notebook`, os dois, nenhum, id que não existe e caracteres especiais.
- "Ver na nota" com o layout já montado e com uma nota fora das 100 mais recentes.
- Resposta 404, outra falha e "Tentar de novo", sem carregamento nem tentativas sem fim.
- Respostas fora de ordem ao escolher outra nota ou sair da tela antes de a primeira chegar.
- Sair da nota com um salvamento em andamento, ir a cada uma das outras telas e voltar: abre o texto novo, e a próxima edição não o apaga.
- Um salvamento que começa durante a leitura da nota, dois salvamentos ao mesmo tempo e um que falha em outra tela.
- Criar, buscar e apagar notas a partir de outra tela, inclusive apagar a última nota aberta.
- Caderno atual, destaque, "Você estava aqui" e caderno vazio em cada tela.
- Rolagem por nota, nota menor, nota nova e rolar ou digitar antes da restauração.
- Barra montada uma vez só ao trocar de tela, com a busca e os cadernos abertos mantidos, e sem repetir a animação.
- Menu do celular: fundo, X, Esc, foco, `inert` e mudança da largura da tela em 768 px.
- Um `main` e um `h1` em cada tela.
- Saída da conta seguida de entrada com outra, sem dados da anterior.

### Navegador e E2E

- Navegar com a API simulada entre as quatro telas, em 320, 390, 768, 1024, 1222, 1440 e 2464 px, com a barra aberta e fechada, nos temas claro e escuro.
- Repetir os quatro testes de salvamento feitos no layout, agora passando pelo Estúdio, pela Revisão e pelo Assistente.
- Conferir quadro a quadro que a barra não se move ao trocar de tela. Conferir também o modo com menos movimento.
- Conferir teclado, foco, nomes compridos, zoom de 200% e ausência de rolagem horizontal. Usar o Assistente com os dados carregados, não só com o erro.
- Confirmar que a tela do OpenRouter não mostra a barra e continua abrindo o Assistente.
- Atualizar a jornada E2E do layout: abrir uma nota, editar, passar pelas três telas, voltar ao texto e à posição certos, usar o botão Voltar do navegador e recarregar.
- Rodar a suíte E2E completa uma vez no fim, no build de produção, quando o limite de links permitir.
- Celular de verdade, Firefox, Safari e leitor de tela continuam na lista de verificações pendentes, se não forem testados.

## Documentação

- `docs/02-funcionalidades.md`: barra nas telas, volta à nota e o que se perde ao sair.
- `docs/03-jornada-e-telas.md`: navegação e protótipo aprovado.
- `docs/07-design-system.md`: troca `HomeLogo` e `BackLink` pela barra compartilhada.
- `docs/09-roadmap.md`: inclui esta entrega no layout.
- `docs/decisoes/018-barra-em-todas-as-telas.md` e índice: layout compartilhado, endereço da nota e alternativas. O 014 e o 016 estão reservados. Antes de criar o arquivo, é preciso confirmar que o 018 continua livre.

O design system do Claude só muda depois que a Mari autorizar.

## Entrega

O trabalho continua na branch `epic/editor-layout`, a partir da versão ainda sem commit que tem o tema Papel e as animações. Ele é dividido nestas etapas:

1. **Proteção:** testes de salvamento, endereço e volta para a nota.
2. **Estado compartilhado:** `useWorkspace`, ainda só na tela `/`, sem mudar o que a pessoa vê.
3. **Layout:** grupo de rotas, barra, topo e menu do celular.
4. **Telas:** Estúdio, Revisão e Assistente, sem o "← Voltar".
5. **Volta à nota:** "Você estava aqui", ponto do texto e foco.
6. **Fechamento:** docs, navegador, desempenho, revisão independente com ai-forge e E2E.

Cada etapa termina com testes, lint e typecheck. As etapas 2 e 3 só avançam se os testes de salvamento passarem. Não há mudança no banco, e é possível voltar ao código anterior sem migrar dados.

Commits, push, PR e mudanças no design system só acontecem depois que a Mari autorizar. O plano de subnotas é escrito depois que o layout entrar na `main` e parte desta estrutura.

## Critérios de aceite

- [ ] A barra continua no lugar ao trocar entre a nota, o Estúdio, a Revisão e o Assistente, sem recarregar nem repetir a animação.
- [ ] O Estúdio aparece uma vez na barra, com o caderno certo, e nunca dentro dos cadernos.
- [ ] A tela aberta e a última nota ficam claras, também para leitores de tela.
- [ ] A pessoa volta para a mesma nota e o mesmo ponto do texto.
- [ ] Trocar de tela durante um salvamento não abre texto antigo nem deixa a próxima edição apagar o novo.
- [ ] "Ver na nota", a busca, o botão Voltar do navegador e a recarga abrem a nota certa, inclusive uma nota antiga.
- [ ] Uma nota que não existe ou não pode ser acessada não deixa a tela presa nem mostra dados.
- [ ] A preferência da barra vale em todas as telas, e o menu do celular funciona por toque e teclado.
- [ ] As telas de entrada e de conclusão da conexão com o OpenRouter continuam sem barra.
- [ ] O layout funciona nas larguras testadas, nos dois temas, com zoom de 200% e com movimento reduzido.
- [ ] Testes, lint, typecheck, E2E, revisão e checklist de segurança estão concluídos, e o que não foi testado está registrado.
