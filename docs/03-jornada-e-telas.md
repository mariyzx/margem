# Jornada e telas

Regra geral: **web pra escrever e organizar** (teclado, depois da aula); **celular pra revisar e ler** (5 a 10 minutos, em qualquer lugar). A turma acontece nos dois. No celular dá pra ler notas e fazer pequenas correções.

## Jornada

| # | Etapa | Onde | O que a pessoa faz | Técnica | Tela |
| --- | --- | --- | --- | --- | --- |
| 1 | Entrar | Web e celular | Chega por convite ou pelo site, entra sem senha. | — | Entrar |
| 2 | Primeiro caderno | Web | Cria o caderno da matéria e vai pra primeira nota. | Organizar por matéria facilita intercalar | Primeiro caderno |
| 3 | Depois da aula | Web | Sobe o material, escreve de memória e só depois abre o material pra completar. O que faltou vira pergunta. | Recuperação + geração | Nova nota |
| 4 | Marcar o que importa | Web | Marca lacunas, cria perguntas, aprova sugestões da IA, pede pra IA conferir. | Perguntas de várias origens | Editor e margem |
| 5 | Fixar no mesmo dia | Web | Modo Estudar na nota, ou quiz e flashcards no Estúdio. | Testar logo depois de estudar | Modo Estudar, Estúdio |
| 6 | Ligar ideias | Web | Liga notas no canvas e testa o mapa com blocos escondidos. | Mapa como teste | Mapa de memória (a desenhar) |
| 7 | Dias seguintes | Celular | Lembrete → revisão do dia → abre a nota se travar. | Espaçamento + intercalação | Início no celular, Revisão |
| 8 | Com a turma | Web e celular | Nota do tema da semana, perguntas cruzadas, quiz ao vivo. | Perguntas prontas, explicar pros outros | Turma |
| — | Quando quiser IA | Web | Configura uma vez. | — | Configurações |

## Inventário de telas (protótipo)

Todas no canvas do protótipo, com o nome da prancha entre parênteses.

A nota, o Estúdio, a Revisão do dia e o Assistente de IA usam a mesma barra ([protótipo aprovado](https://claude.ai/artifact/5tF4LDbSsRm49F9pJaudzQ), ADR-018). No celular, ela é um menu. A nota abre em `/#note=<id>`, e um caderno vazio, em `/#notebook=<id>`. O Estúdio abre em `/estudio` (lista de cadernos) e `/estudio/<id>` (um caderno).

| Tela | Prancha | Status |
| --- | --- | --- |
| Entrar, com abertura do logo | `Entrar` | desenhada |
| Primeiro caderno | `PrimeiroCaderno` | desenhada |
| Nova nota (material + escrita contínua) | `NovaNota` | desenhada |
| Editor com margem, modo Estudar, revisão (web) | `Web` | desenhada |
| Estúdio (visão geral, ler e praticar, sessão guiada) | `Estudio` | desenhada |
| Estúdio: lista de cadernos | — | sem protótipo, spec 2026-12-02 |
| Turma | `Turma` | desenhada |
| Configurações: assistente de IA | `Configuracoes` | desenhada |
| Celular: início com revisão do dia | `CelularInicio` | desenhada |
| Celular: nota e revisão | `Main` | desenhada |
| Marca: ícone e wordmark | `Marca` | desenhada |
| Mapa de memória (canvas) | — | a desenhar |
| Sessão guiada no celular como revisão do dia | — | a desenhar |

O protótipo é referência de **comportamento e visual**, não de código: ele usa dados fictícios e simula IA com palavras-chave.

**Editor no computador:** o topo fixo mostra o caderno, a nota, o salvamento e os controles. A barra lateral e a margem fecham separadamente. O layout aprovado está no [protótipo do editor amplo](https://claude.ai/artifact/HKQha1p7zhmaMhnD7VdouY). O protótipo original continua sendo a referência do que não mudou.
