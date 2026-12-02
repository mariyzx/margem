# ADR-018: Barra de cadernos em todas as telas

- **Status:** Aceita
- **Data:** 2026-12-01
- **Decisão 8 substituída pela [ADR-019](019-estudio-lista-de-cadernos.md).**

Mari confirmou os endereços com `#` (decisão 2) em 2026-12-01. A verificação de login (decisão 5) ainda precisa da revisão de uma pessoa antes do merge.

## Contexto

A barra sumia no Estúdio, na Revisão do dia e no Assistente de IA. Mari não sabia mais onde estava e não aprovou uma seta no topo nem um "← Voltar" dentro da tela. Mari escolheu manter a barra nas três telas, no [protótipo](https://claude.ai/artifact/5tF4LDbSsRm49F9pJaudzQ).

Durante a implementação, apareceu um risco de perda de texto. Com endereços `?note=`, usar Voltar depois de recarregar a página fazia o Next pedir dados da página ao servidor. Se esse pedido falhasse, o Next recarregava a página inteira, e o texto ainda não salvo podia se perder.

## Decisão

1. Um layout do grupo de rotas `(app)` mantém a barra e os dados montados nas quatro telas. A entrada e o fim da conexão com o OpenRouter ficam fora dele.
2. Na tela `/`, o endereço decide o que abrir: `/#note=<id>`, depois `/#notebook=<id>` e, por fim, a última nota. Eles usam `#`, e não `?`, porque o que vem depois de `#` não vai para o servidor. Em um teste no Chromium, no build de produção anterior, com a API simulada e os pedidos de dados da página bloqueados, os endereços com `#` não fizeram nenhum pedido, e o editor continuou aberto. Esse primeiro teste verificou o comportamento do navegador e do Next, não o código final. Depois, o código final passou em 18 grupos de testes no Chromium, com a API simulada, incluindo Voltar e Avançar com esses pedidos bloqueados. O app lê o endereço ao carregar e acompanha `popstate` e `hashchange`.
3. Trocar de nota dentro de `/` usa o histórico do navegador (`pushState` e `replaceState`), e não o roteador do Next. O roteador pode fazer um pedido ao servidor. Se ele falhar ou estiver desatualizado, o Next recarrega a página inteira, com o editor ainda montado. O histórico nativo não faz pedido nem rola a página. O roteador só é usado para abrir `/` a partir de outra tela, para ir a `/entrar` e, se o navegador já estiver indo para outra tela com `/` ainda montada, para a nota ou o caderno que a pessoa escolher.
4. Endereços antigos com `?note=` ou `?notebook=` são convertidos para `#` antes de qualquer nota abrir, depois que os salvamentos já em andamento nesta aba terminam. O app não cria mais endereços com `?`, nem em "Ver na nota".
5. Cada visita à tela `/` espera a própria verificação de login antes de abrir uma nota, e mostra o esqueleto enquanto isso. Sem sessão, ou se a verificação falhar, o app vai para `/entrar`, mas nunca enquanto uma nota dessa visita está aberta. Uma verificação antiga não abre uma nota nem redireciona uma visita posterior. Se o formulário de novo caderno já estiver aberto, ele continua aberto durante a verificação. **Uma pessoa precisa revisar esta decisão antes do merge.**
6. Ao sair da nota, o app descarta o documento da memória. Ao voltar, espera os salvamentos já iniciados e busca a nota na API.
7. A última nota e a rolagem de cada nota ficam só na memória da aba.
8. O Estúdio é um item único da barra e usa o caderno atual.

## Alternativas

- **Seta ou botão de voltar:** ajuda a sair, mas não mostra onde a pessoa está.
- **Repetir a barra em cada tela:** ela seria recriada a cada troca e perderia a busca, os cadernos abertos e a rolagem.
- **Guardar o documento ao sair:** abriria mais rápido, mas poderia mostrar um texto antigo. A próxima edição poderia apagar o novo.
- **Ler o endereço só ao carregar:** "Ver na nota" deixaria de funcionar com o layout montado. Por isso, o app lê o endereço ao carregar e também em `popstate` e `hashchange`.
- **Endereços com `?`:** Voltar depois de recarregar fazia o Next pedir dados ao servidor, e uma falha recarregava a página inteira.
- **Roteador do Next dentro de `/`:** um pedido que falha ou está desatualizado faz o Next recarregar a página sem desmontar o editor, e o texto não salvo pode se perder.
- **Manter a nota aberta só na memória, sem endereço:** Recarregar, Voltar e "Ver na nota" deixariam de funcionar, e o texto poderia ficar mais antigo do que o salvo.
- **Estúdio dentro de cada caderno:** repetiria o item na barra. Mari pediu para desfazer essa opção.

## Consequências

- As navegações internas não usam a rolagem automática do Next. O app controla a rolagem.
- Voltar a uma nota depende da API. Se um salvamento nunca terminar, a nota dele não abre. Um endereço antigo com `?` também espera todos os salvamentos em andamento na aba. As outras telas continuam funcionando.
- O que já ficava só na memória do Estúdio, da Revisão e do Assistente ainda se perde ao sair dessas telas.
- O último salvamento ao sair da nota ainda pode falhar, sem uma nova tentativa depois que ela sai da tela.
- **Risco que continua:** links para outras telas, e Voltar ou Avançar até elas, ainda podem recarregar a página inteira se o servidor falhar ou se houver uma versão nova do app. Esse risco já existia, mas, com a barra, fica mais fácil sair para outra tela.
- Os testes cobrem o Chromium com a API simulada. Eles não cobrem Firefox, Safari, aparelhos reais, leitores de tela nem a API real.
- O layout confere o usuário antes das quatro telas. Sem sessão, ou com resposta 401, o app vai para `/entrar`. Se a verificação falhar por rede ou erro do servidor, Mari decidiu em 2026-12-01 que o layout mostra o erro com "Tentar de novo". A verificação de cada visita a `/` (decisão 5) continua igual.
- A verificação de login de cada visita a `/` precisa da revisão de uma pessoa antes do merge.
