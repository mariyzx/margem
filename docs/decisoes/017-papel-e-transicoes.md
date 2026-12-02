# ADR-017: Tema claro em tom de papel e transições nos painéis

- **Status:** Aceita
- **Data:** 2026-12-01

## Contexto

Ao testar o novo layout do editor (ADR-015), a Mari achou o tema claro forte demais para os olhos. Os botões de tema e de fechar a barra lateral ficavam juntos, e os painéis abriam e fechavam de repente.

A escolha foi feita em um [protótipo](https://claude.ai/artifact/LGk2DTxkSbaMoD5yVSw5ee) que comparava três paletas, duas posições para os botões e o app com e sem animações.

## Decisão

1. O tema claro usa a paleta Papel, com fundos quentes e menos brilho. O tema escuro não muda.
2. O botão de tema fica no rodapé da barra lateral, ao lado do e-mail. O de fechar continua no topo, perto de onde "Cadernos" aparece depois.
3. Painéis, texto largo, entrada da nota e troca de tema usam `--dur-slow`. O seletor Escrever/Estudar e a cor das lacunas usam `--dur-base`.
4. Um painel, uma lista de notas ou uma barra que está fechando recebe `inert` na hora e só sai do layout no fim da animação. Um painel que está abrindo pode receber foco na hora.
5. As animações de abrir e fechar só rodam depois de uma ação da pessoa, não a cada nota aberta.
6. Com `prefers-reduced-motion`, tudo muda na hora.

## Alternativas

- **Sépia:** é mais amarelado, e o amarelo das lacunas se destaca menos.
- **Fechar a barra lateral pelo rodapé:** a pessoa fecharia em um canto da tela e abriria no outro.
- **Desmontar o painel depois da animação:** apagaria rascunhos e respostas.
- **Animar a cor de cada elemento na troca de tema:** cores herdadas poderiam mudar em momentos diferentes. A View Transitions API faz uma única transição com a página inteira.

## Consequências

- O verde `correct` não deve ser usado em texto sobre `selected`: o contraste é 4,29:1. Um teste confere as outras combinações de `ink`, `ink-muted`, `bic`, `correct`, `turma` e `danger` com `ground`, `paper`, `margin`, `sidebar`, `hover` e `selected`, com mínimo de 4,5:1. Ele não cobre `marker-soft`, fundos com transparência nem as cores fixas do menu de seleção.
- Enquanto a margem está fechada, as perguntas mantêm as últimas posições medidas. Quando ela abre, as posições são medidas de novo antes de aparecer.
- Sem suporte a `@starting-style`, `transition-behavior: allow-discrete` ou à View Transitions API, parte das mudanças acontece na hora, sem perder nenhuma função.
- No texto largo e em telas menores, as linhas podem mudar durante a animação.
- O e-mail de entrada continua com as cores antigas.
