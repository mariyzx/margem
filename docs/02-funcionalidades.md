# Funcionalidades

Cada seção traz o comportamento esperado e critérios de aceite. Fase de cada item em `09-roadmap.md`. Visual de referência no protótipo (link em `AGENTS.md`).

## 1. Conta e entrada

- Entrar sem senha, com a conta Google ([ADR-021](decisoes/021-login-so-com-google.md)).
- Convite de turma por link: quem entra pelo convite cai direto na turma depois do login.
- Abertura com a animação do logo, uma vez por sessão, pulada com `prefers-reduced-motion`.

Aceite:
- [ ] A tela de entrada mostra só "Continuar com Google".
- [ ] Usuário convidado vê "<Pessoa> te convidou pra <Turma>" antes de entrar.

## 2. Cadernos

- Criar caderno com nome e cor (paleta fechada de cores de caderno do design system).
- Primeiro acesso: estado vazio que leva a criar o primeiro caderno e, em seguida, a primeira nota.
- Barra lateral com árvore caderno → notas.
- A barra lateral mostra o total de notas e pode ser fechada no computador. Com ela fechada, "Cadernos" aparece no topo. A escolha fica salva no navegador.
- A mesma barra aparece na nota, no Estúdio, na Revisão do dia e no Assistente de IA. Fora da nota, a última aparece com "Você estava aqui". Clicar nela ou no logo volta para a mesma nota e o mesmo ponto do texto. Recarregar mantém a nota, mas não o ponto. Sair do Estúdio, da Revisão ou do Assistente apaga o que ainda não foi salvo. Os endereços das notas usam `#` (`/#note=<id>`, `/#notebook=<id>`) (ADR-018). O item "Estúdio" da barra abre `/estudio`, a lista de cadernos (ADR-019).

Aceite:
- [ ] Criar caderno sem nome mostra erro no campo e não cria.
- [ ] Depois de criar, o botão principal é "Escrever a primeira nota".

## 3. Nova nota (material → de memória → completar)

Fluxo em dois passos, numa nota só:
1. **Material (opcional):** subir arquivo (PDF, slides, documento), colar link (vídeo: transcrição; página: texto) ou colar texto. Vira uma `Source` do caderno.
2. **Escrever a nota:** o material fica fechado num painel lateral. A pessoa escreve de memória. Quando clica em "Abrir o material", o conteúdo aparece no painel e ela **continua na mesma nota**. O editor marca a origem de cada parágrafo: `memory` (barra cinza) antes de abrir, `material` (barra azul) depois. Listas têm uma barra só, à esquerda dos marcadores, com a origem da lista; nada dentro da lista tem barra própria, e linhas vazias ficam sem barra (decisão de 27/11/2026).
3. Com IA conectada, o painel mostra **"O que faltou na sua memória"**: pontos principais da fonte que não aparecem no texto escrito de memória. Cada um tem "Virar pergunta da revisão". Sem IA, mostra o convite pra conectar uma conta e o botão de prompt pronto. A comparação sem IA (similaridade de embeddings) foi tirada em 28/11/2026: devolvia trechos da fonte cortados no meio, que não ajudavam a ver o que faltou.
- "Material" abre e fecha o painel, sem mudar a origem do texto. Só "Abrir o material", dentro dele, registra a abertura e muda a origem dos próximos blocos.
- Quando Enter divide um bloco vazio, ou um bloco com texto no começo ou no fim, o novo bloco vazio recebe a origem atual e um `blockId` novo. No meio do texto, as duas partes mantêm a origem e o `blockId`. Mudar o tipo de um bloco mantém os dois. Unir dois blocos inteiros com origens diferentes resulta em `memory`, inclusive no texto que era `material`. Ao colar ou apagar, se sobrar texto `memory` depois da alteração, o bloco onde ele ficar também será `memory`. Uma lista nova segue a origem do texto dela: `memory` se algum texto for `memory`, senão `material`; se for vazia, usa a origem atual. Listas unidas ficam `memory` se uma delas ou algum texto delas for `memory`.

Aceite:
- [ ] Não existe um segundo campo de texto pra completar: é o mesmo editor.
- [ ] A origem fica salva por bloco e sobrevive a edições (editar um parágrafo `memory` não muda a origem dele).
- [ ] O material só aparece depois do clique em "Abrir o material".
- [ ] A IA não insere texto na nota; ela só lista o que faltou.

## 4. Editor da nota

- Editor de blocos (TipTap): título, parágrafo, listas, código com destaque, dúvida, imagem. Menu "/" para inserir blocos.
- **Selecionar um trecho** abre a barra de seleção: "Esconder como lacuna" (ou "Tirar lacuna") e "Virar pergunta".
- **Margem** à direita: perguntas presas aos trechos, na altura do trecho. Cada pergunta mostra o **trecho citado** entre aspas, com a cor do autor; clicar destaca o trecho na nota e a borda do cartão.
- Sugestões da IA aparecem como perguntas "IA, revise" com Aprovar/Descartar. Só entram na revisão depois de aprovadas.
- Alternância **Escrever / Estudar** (ver 5).
- Uma barra fixa oferece as formatações principais, além de Lacuna e Pergunta. No celular, só o topo fica fixo e a barra rola junto com a nota.
- A margem pode ser fechada sem perder o que a pessoa está fazendo. A partir de 1024 px, as perguntas ficam perto dos trechos, sem cobrir umas às outras. Abaixo disso, aparecem em uma lista depois do texto.
- O texto tem até 680 px por padrão e até 900 px com "Texto largo". Com as duas laterais fechadas, fica centralizado.
- Presença: avatares de quem está vendo a nota.

Aceite:
- [ ] Pergunta continua presa ao trecho certo depois de edições ao redor (âncora relativa, ver `05-modelo-de-dados.md`).
- [ ] Se o trecho da pergunta for apagado, a pergunta fica "sem trecho" e continua visível, em vez de sumir.
- [ ] Lacuna e pergunta criadas aqui aparecem na revisão a partir do dia seguinte.

## 5. Modo Estudar

- Mesma nota; lacunas viram espaços escondidos do tamanho do texto, que se revelam no clique.
- Perguntas da margem pedem "Mostrar resposta" e depois "Acertei" / "Errei".
- Faixa no topo com o progresso (lacunas reveladas, perguntas respondidas) e "Mandar erros pra revisão".
- Sugestões da IA não aprovadas não aparecem.
- Entrar no modo Estudar não abre a margem. Se ela estiver fechada, o botão mostra quantas perguntas há.

Aceite:
- [ ] Revelar uma lacuna não desloca o texto (só cor muda).
- [ ] O que foi marcado como "Errei" fica com vencimento próximo no FSRS.

## 6. Revisão do dia

- Fila com os itens vencidos, misturando temas parecidos da mesma matéria.
- Cartão: pergunta → "Mostrar resposta" → Errei / Difícil / Fácil, com o próximo intervalo escrito no botão.
- Link "Ver isso na minha nota" pro trecho de origem.
- No celular, é a tela inicial, com lembrete (notificação PWA ou e-mail).

Aceite:
- [ ] Intervalos vêm do `ts-fsrs`, nunca calculados à mão na UI.
- [ ] Itens da turma (perguntas cruzadas) entram na mesma fila, marcados com o autor.

## 7. Estúdio (a partir das fontes)

**Lista de cadernos (`/estudio`):** o item "Estúdio" da barra abre uma lista com um cartão por caderno, na mesma ordem da barra (ADR-019).
- Cada cartão mostra "Você domina X%" e "N fontes · M práticas". O domínio do caderno é a soma dos itens dominados de todas as fontes ÷ a soma dos itens de revisão de todas as fontes, arredondado. Não é a média das porcentagens das fontes, para que uma fonte com 2 itens não pese o mesmo que uma com 40. Sem nenhum item de revisão, o cartão mostra só "N fontes · M práticas".
- O caderno sem material aparece apagado, com "Ainda sem material", e continua sendo um link.
- Clicar no cartão abre os três modos daquele caderno, com "Estúdio / <caderno>" no topo. "Estúdio" no título volta para a lista.

Três modos na mesma tela, com navegação fixa e transição entre eles:
1. **Visão geral (fichário):** cada fonte como cartão, com "você domina X%", baralhos de prática e as ações "Praticar" e "Abrir material". Ordenado do mais fraco pro mais forte. Inclui "Estudar o mais fraco, 20 min".
   - "Você domina X%" (decisão de 27/11/2026): % dos itens de revisão da fonte cuja **última avaliação** foi "difícil" ou "fácil"; item nunca revisado conta como não dominado. Os itens de uma fonte são as práticas aprovadas dela e as perguntas aprovadas das notas ligadas a ela (as lacunas das notas entram quando virarem item de revisão). Fonte sem nenhum item fica no fim, sem porcentagem.
2. **Ler e praticar (folha com margem):** a fonte como uma folha, com abas de fichário pra cada fonte. A prática escolhida aparece na margem, ao lado do parágrafo de onde saiu: quiz (resposta escrita), lacunas na fonte, flashcards, "por quê?". "Pergunte ao caderno" fica no pé da folha, e a resposta cai na margem citando o trecho.
3. **Sessão guiada:** a pessoa escolhe fontes e tempo (10, 20 ou 40 min); o app monta um roteiro misturando lacuna, quiz e "por quê?", uma atividade por vez, com o trecho de origem escondido até conferir.
   - Decisões de 27/11/2026: a avaliação da sessão (Errei / Difícil / Fácil) **entra no FSRS**, como na revisão do dia, e por isso muda o "você domina X%"; "Pular" não grava nada. O roteiro usa só práticas aprovadas de lacuna, quiz e "por quê?" das fontes escolhidas, com as mais fracas primeiro (nunca revisadas ou com última avaliação "Errei", depois as vencidas, depois o resto) e tipo e fonte intercalados sempre que der. São 8, 16 ou 32 atividades (cerca de 75 s cada); o tempo restante é estimado pelas atividades que faltam.

Consulta (secundário): resumo (bloqueado até a nota da fonte existir), slides, mapa mental (abre no canvas como mapa de memória), áudio.

Aceite:
- [ ] Toda prática gerada vira `ReviewItem` ligado ao `SourceChunk` de origem, depois que a pessoa aprova (as da IA nascem pendentes, como as sugestões de pergunta; decisão de 27/11/2026).
- [ ] Respostas de "Pergunte ao caderno" sempre citam nota ou trecho de fonte; sem fonte encontrada, dizem que não encontraram.
- [ ] Sem IA conectada, os geradores mostram o botão de prompt pronto.

## 8. Turma

- Criar turma ligada a um caderno; convidar por link.
- **Tema da semana:** cada pessoa escreve a própria nota; as das outras ficam escondidas até ela publicar (mínimo de 40 caracteres).
- Status de revisão do dia de cada membro ("revisou" / "ainda não").
- **Perguntas cruzadas:** perguntas que os outros escreveram entram na sua revisão.
- **Quiz ao vivo:** sessão em tempo real com as perguntas do grupo, com lembrete.

Aceite:
- [ ] A API nunca devolve as notas dos outros antes de a pessoa publicar a dela (regra no back, não só na UI).

## 9. Mapa de memória (canvas)

- Canvas com notas e trechos como blocos, ligados por setas com rótulo ("cache usa TTL").
- Bloco no canvas e nota no editor são a mesma entidade: editar um muda o outro.
- Modo teste: o app esconde blocos ou rótulos de ligação pra completar de cabeça; "Redesenhe do zero" compara com o original.
- Ligações podem virar cards ("Como cache se relaciona com TTL?").

Ainda não desenhado no protótipo. Ver roadmap.

## 10. Assistente de IA (configurações)

- Um interruptor **Usar IA** (ligado por padrão).
- **Conectar uma conta grátis:** OpenRouter com login ou Groq com chave colada. "Testar e salvar" antes de guardar a chave. Sem conta conectada, a IA não roda dentro do app (ADR-013).
- Sem seletor de modelo: o app escolhe o modelo de cada tarefa.
- A tela diz pra onde vai o texto: com OpenRouter ou Groq, passa pelo provedor.
- Liga/desliga por recurso: sugerir lacunas e perguntas, corrigir respostas abertas, explicar quando errar, conversar com o caderno.
- Sem conta conectada: cada recurso de IA convida a conectar uma conta grátis (link pra `/configuracoes/ia`) e oferece na hora o botão de prompt pronto.
- Fallback: se a conta da pessoa falhar ou a cota acabar, tentar a outra conta conectada; se nenhuma responder, oferecer o botão de prompt pronto pra aquela tarefa.

Aceite:
- [ ] Chave salva criptografada; o front recebe só os 4 últimos caracteres.
- [ ] Remover a chave apaga o segredo, não só esconde.

Detalhes em `06-ia.md`.
