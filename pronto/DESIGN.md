---
colors:
  primary: "#F4F0E5"
  secondary: "#BEBBB0"
  accent: "#E7B849"
  danger: "#FF928B"
  neutral: "#101110"
  surface: "#20211F"
  border: "#454640"
  surface-muted: "#30312D"
dark:
  primary: "#F4F0E5"
  secondary: "#BEBBB0"
  accent: "#E7B849"
  danger: "#FF928B"
  neutral: "#101110"
  surface: "#20211F"
  border: "#454640"
  surface-muted: "#30312D"
shell:
  nav: none
---

# Sistema de design · Rotina do Atleticano

Referência da edição Android **0.3.0-alpha.1**. A criança encontra o saldo e as tarefas no primeiro olhar. A estrela celebra o envio de uma tarefa, e a aprovação da família credita o saldo. A manchete dá espaço a uma notícia real do Atlético, com autoria e data preservadas. [Abrir o guia visual em HTML](../docs/android/design-system.html)

| Hoje | Comemoração | Notícia | Prêmios |
| --- | --- | --- | --- |
| <a href="../screenshots/android/hoje.png"><img src="../screenshots/android/hoje.png" width="160" alt="Arquibancada, saudação a Bia, saldo de 12 estrelas e três tarefas visíveis."></a> | <a href="../screenshots/android/celebracao.png"><img src="../screenshots/android/celebracao.png" width="160" alt="Estrela sobre bandeiras, Arrasou!, tarefa enviada e três estrelas aguardando aprovação."></a> | <a href="../screenshots/android/manchete.png"><img src="../screenshots/android/manchete.png" width="160" alt="Manchete em serifa, fonte Rádio Itatiaia, data e ação de abrir a matéria."></a> | <a href="../screenshots/android/premios.png"><img src="../screenshots/android/premios.png" width="160" alt="Saldo, catálogo de prêmios, preços em estrelas e ações disponíveis."></a> |

As quatro capturas mostram o aplicativo em emulador. Toque em uma delas para ampliar.

## Cores e contraste

O Android usa a mesma composição nas preferências clara e escura do aparelho. Papel marfim sustenta tarefas, prêmios, formulários e matéria. Tinta preta sustenta as barras, o placar e a comemoração. A troca de superfície determina a cor do texto. Os nomes abaixo correspondem aos recursos Android. Entre parênteses aparece o nome usado no Pronto.

| Uso | Fundo | Texto ou ícone sobre o fundo | Contraste do par |
| --- | --- | --- | --- |
| Página e matéria | `club_paper` (`primary`) · `#F4F0E5` | `club_ink` (`neutral`) · `#101110` | 16,6∶1 |
| Descrição e horário em papel | `club_paper` · `#F4F0E5` | `club_paper_muted` · `#5D584D` | 6,2∶1 |
| Cartão de tarefa ou prêmio | `club_paper_panel` · `#FFFCF4` | `club_ink` · `#101110`, contorno `club_paper_rule` · `#DAD4C5` | 18,5∶1 |
| Barra ou faixa de comemoração | `club_ink` · `#101110` | `club_paper` · `#F4F0E5` | 16,6∶1 |
| Destino selecionado | `club_ink_panel` (`surface`) · `#20211F` | `club_gold` (`accent`) · `#E7B849` | 8,7∶1 |
| Botão principal e valor da tarefa enviada | `club_gold` · `#E7B849` | `club_ink` · `#101110` | 10,2∶1 |
| Custo em estrelas, saldo em Prêmios, aviso de cache | `club_gold_pale` · `#F4E4B7` | `club_gold_dark` · `#694D0D` | 6,2∶1 |
| Aprovada ou fila de revisão em dia | `club_approved_pale` · `#DAE9DB` | `club_approved` · `#28583D` | 6,5∶1 |
| Falha | `club_warning_pale` · `#F9E1D7` | `club_warning` · `#862D21` | 7,0∶1 |
| Crédito da notícia | `club_paper` · `#F4F0E5` | `#73541B` | 6,1∶1 |
| Resumo da notícia | `club_paper` · `#F4F0E5` | `#3F403B` | 9,2∶1 |
| Texto auxiliar do recibo | `club_paper` · `#F4F0E5` | `#535249` | 6,9∶1 |

Ícones inativos sobre a barra preta usam `club_ink_muted` (`secondary`, `#BEBBB0`). No tema Pronto, `border` é `#454640` para o contorno sobre tinta, `surface-muted` é `#30312D` e `danger` é `#FF928B` para fundo escuro. O texto “Precisa refazer” usa o vermelho escuro sobre a superfície clara e pode vir acompanhado do motivo. Cada estado inclui texto. [Paleta Android](../android/app/src/main/res/values/club_colors.xml) · [Tema Android](../android/app/src/main/res/values/styles.xml) · [Estilos dos cartões](native.cue)

## Tipografia, escala e espaço

O APK usa famílias do próprio Android, disponíveis offline. A condensada dá presença ao placar e aos títulos. A serifa identifica imediatamente o texto jornalístico. Os nomes de tarefas e os controles mantêm a leitura familiar da fonte de interface.

| Elemento | Família e peso | Tamanho em sp |
| --- | --- | --- |
| Saudação de Hoje · saldo de Hoje | `sans-serif-condensed`, 900 | 48 · 40 |
| Título de tela nativa · saldo de Prêmios · título de seção | `sans-serif-condensed`, 900 | 40 · 35 · 25 |
| Data e legenda do saldo no placar | `sans-serif-medium`, maiúsculas em pt-BR, espaçamento de 0,07 em | 12 |
| Nome da tarefa · descrição · horário e estado | `sans-serif-medium` no nome e no estado, `sans-serif` nos detalhes | 17 · 14 · 13 |
| Rótulo de botão · navegação inferior · abas da família | `sans-serif-medium` | 15 · 13 · 14 |
| “Arrasou!” · nome da tarefa · estrelas no recibo | `sans-serif-condensed`, negrito | 64 · 29 · 33 |
| Cabeçalho “Notícias do Galo” · manchete | Condensada em negrito · `serif` em negrito | 32 · 34 |
| Fonte e data · resumo | Sem serifa em negrito · sem serifa regular | 15 · 18 |

Usar **sp** para texto e **dp** para espaço, bordas e alvos de toque. As listas nativas têm margem lateral de 20 dp e início de conteúdo a 16 dp. Comemoração, notícia e botão de abrir matéria usam 24 dp nas laterais. Os cartões de lista têm contorno de 1 dp, raio de 11 dp e intervalo vertical de 7 dp. Dentro de um painel, reservar 12 dp nas laterais e 11 dp na vertical.

As alturas de componentes com texto são mínimas. A página rola com texto ampliado, teclado aberto ou aparelho em paisagem. Com escala de fonte acima de 1,3× ou largura abaixo de 340 dp, as ações agrupadas da gestão e os controles da linha de tarefa passam para uma coluna. A manchete usa toda a altura necessária. Na revisão visual a 200%, conferir o fim da manchete, a data e o acesso às duas ações. [Componentes Android](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt) · [Registro das famílias no DivKit](../android/app/src/main/java/br/com/andrepaim/galoroutine/ProntoCards.kt)

## Componentes da rotina

| Componente | Composição e comportamento |
| --- | --- |
| Placar de Hoje | Fundo fotográfico a toda largura, mínimo de 174 dp e filete dourado de 3 dp abaixo. Data local, saudação com o nome e saldo aprovado. Estrelas aguardando revisão aparecem em uma linha separada. O conteúdo determina a altura. A primeira tarefa deve aparecer na abertura em escala normal. |
| Progresso | Mostrar “0 de 3 concluídas”, por exemplo. A barra tem 5 dp, trilho `club_paper_rule` e preenchimento dourado. Contar as tarefas enviadas e aprovadas. O texto anuncia o progresso ao leitor de tela. |
| Linha de tarefa | Mínimo de 70 dp. Ícone em caixa de 37 dp, nome e dados no centro, valor e ação no final. A linha disponível aceita toque e expõe um botão com o nome da tarefa para teclado e leitor de tela. |
| Etiqueta de estrelas | Número seguido de ★, texto de 14 sp sobre dourado claro, raio de 5 dp e preenchimento de 7 × 2 dp. Usar para valor ou custo. O valor em destaque na comemoração tem sua própria escala de 33 sp. |
| Painel de prêmio | Ícone em caixa de 42 dp, nome, descrição e custo. Mostrar “Pedir” quando houver saldo e disponibilidade. Nos demais casos, mostrar “Saldo insuficiente” ou “Esgotada”. O histórico usa “Aguardando responsável”, “Entregue” e “Recusado”. |
| Ação principal | Botão nativo dourado com texto preto, alvo mínimo de 48 dp, raio de 8 dp, preenchimento de 13 × 6 dp. A ação secundária usa fundo transparente e mantém o alvo. O toque aplica uma onda escura sobre papel e uma onda clara sobre tinta. |
| Campos e avisos | Campo nativo de 16 sp com mínimo de 52 dp e rótulo associado. Opções e caixas de seleção têm mínimo de 48 dp. Mostrar erro junto ao campo e preservar a edição. A faixa offline informa “Sem conexão · mostrando o que está salvo”. |

### Estados de uma tarefa

| Situação | Como aparece | Ação |
| --- | --- | --- |
| Disponível para o dia e período | Cartão claro, horário, descrição quando presente e valor em estrelas | Concluir |
| Enviada | “Aguardando revisão”. Se a gravação ainda estiver no aparelho, “Aguardando sincronização” | Desfazer, enquanto for permitido modificar o dia |
| Aprovada | Fundo verde-claro, marca de confirmação e “Aprovada”. As estrelas passam a integrar o saldo | Leitura |
| Devolvida pela família | “Precisa refazer”, com o motivo quando informado | Concluir de novo, enquanto o dia aceitar alterações |
| Dia salvo anterior ao dia atual ou período fechado | Nota informa o último dia salvo ou a necessidade de um período aberto | Consulta |

Na revisão, cada item mostra nome e estrelas. As tarefas trazem a data e as ações “Aprovar” e “Recusar”. Os pedidos de prêmio trazem “Entregar” e “Recusar”. Após aprovação, a criança encontra o novo saldo em Hoje. [Linhas, prêmios e revisão](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt)

## Navegação e ícones

A barra superior em tinta tem mínimo de 58 dp. Em Hoje e Prêmios a barra inferior distribui três destinos com larguras iguais, alvo mínimo de 62 dp, ícone de 21 dp e rótulo de 13 sp. A seleção combina painel preenchido, ícone e texto dourados e estado selecionado para acessibilidade. As ações da barra superior têm alvo de 48 × 48 dp.

| Recurso ou símbolo | Uso e tamanho | Nome anunciado |
| --- | --- | --- |
| `club_checklist` · lista marcada | Destino Hoje, 21 dp. Alternativa ao emoji de tarefa | Hoje |
| `club_prize` · taça | Destino Prêmios, 21 dp. Alternativa ao emoji de prêmio | Meus prêmios |
| `club_news` · jornal | Destino Notícias, 21 dp | Notícias do Galo |
| `club_family` · duas pessoas | Barra superior, 24 dp. Presente em aparelho com papel de responsável | Área dos responsáveis |
| `club_more` · três pontos | Barra superior, 24 dp. Abre as opções da tela | Mais opções |
| `club_back` · seta à esquerda | Barra superior, 24 dp. Na página Pronto o glifo ← tem 22 sp | Voltar para hoje ou Voltar para revisões |
| `club_star` · estrela | Saldo de Hoje, caixa de 27 dp. Saldo de Prêmios, 26 dp | O número anuncia “1 estrela disponível” ou “12 estrelas disponíveis” |
| `club_check` · visto | 15 dp junto a Concluir. Na tarefa aprovada, ocupa a caixa do ícone com 5 dp de margem interna | “Concluir: Organizar a mochila”, por exemplo, ou o texto “Aprovada” |
| `club_external` · abrir externamente | 20 dp à direita do botão de leitura | Ler notícia completa |

Os vetores `club_*` usam prancheta de 24 × 24 e recebem a cor do componente. O emoji escolhido pela família tem 19 sp e acompanha o nome em texto. Ocultar da leitura os desenhos que repetem um rótulo. Nomear cada botão de lista com verbo e item, inclusive “Pedir: 30 min de videogame”. [Vetores Android](../android/app/src/main/res/drawable) · [Rótulos e plurais](../android/app/src/main/res/values/club_strings.xml)

**Área da família.** O ícone de pessoas leva ao PIN. Após o desbloqueio, a barra “Área da família” acompanha as abas Revisões, Rotina e Períodos. As três ocupam larguras iguais com alvo mínimo de 48 dp. A aba ativa tem fundo preto, texto marfim e raio de 9 dp. “Rotina” anuncia “Gerenciar rotina”. A seta de Rotina e Períodos volta às revisões. A saída para Hoje encerra a sessão de responsável. Comemoração e notícia usam sua própria composição, com uma única saída visível em cada tela. [Rotas e transições](program.cue) · [Montagem das barras](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

## Escudo, arquibancada e estrela

- **Escudo CAM.** Manter a proporção original. No cabeçalho de marca, usar caixa marfim de 36 dp com margem interna de 4 dp. Usar 32 dp no recibo e 48 dp na notícia. Os dois cartões anunciam “Atlético Mineiro”. O ícone adaptativo do aplicativo usa o escudo com recuo de 18% sobre `#F4C64E`, além da camada monocromática para o ícone temático. [Escudo dos cartões](../frontend/public/atletico-badge.svg) · [Ícone adaptativo](../android/app/src/main/res/drawable/galo_icon.xml) · [Variante temática](../android/app/src/main/res/drawable-v33/galo_icon.xml)
- **Arquibancada de Hoje.** A imagem gerada em preto e branco tem 1440 × 480 px e traz a bandeira à direita. Usar como fundo decorativo do placar, com recorte que favorece a bandeira e degradê de tinta mais opaco à esquerda. O nome, a data e o saldo são texto nativo. A imagem ocupa as dimensões que esses textos determinam. [Arte WebP empacotada](../android/app/src/main/res/drawable-nodpi/matchday_terrace.webp)
- **Comemoração.** A estrela facetada, os raios e as bandeiras formam uma única ilustração vetorial offline a toda largura, em faixa de 206 dp. Ela antecede “Arrasou!” e fica fora da árvore de acessibilidade. O recibo marfim reúne escudo, “Tarefa enviada”, nome, valor e “As estrelas aguardam aprovação”. A gravação da tarefa dispara a comemoração, que entra com escala de 94% a 100% em 300 ms. O temporizador de 1,8 s ou o botão contornado “Ver notícia do Galo” levam à manchete. O botão tem mínimo de 56 dp e raio de 4 dp. [Ilustração](shell/art/estrela.svg) · [Composição](shell/screens/celebration.html)

## Página editorial

Colocar “Voltar para hoje” no topo, em uma faixa preta com altura mínima de 56 dp. O cabeçalho em marfim alinha escudo e “Notícias do Galo”. Um filete preto de 4 dp separa esse cabeçalho da matéria. A manchete começa 22 dp abaixo do filete. Dar à fonte e à data 16 dp de respiro após a manchete e ao resumo 18 dp após o crédito.

A manchete, a publicação, a data e o resumo vêm do feed da família. Manter a data de publicação original, formatada para a família. Ocultar o resumo quando vazio ou quando apenas repete o título. A matéria salva conserva o conteúdo e ganha “Salva no aparelho” no crédito durante a leitura offline. Quando houver endereço HTTPS e conexão, o botão dourado “Ler notícia completa” abre a publicação. Quando o cache estiver vazio ou todas as manchetes já tiverem sido vistas, o texto explica a situação e a saída para Hoje continua acessível. A página editorial usa apenas o escudo como imagem. [Composição da matéria](shell/screens/news.html) · [Medidas e cores DivKit](native.cue) · [Conteúdo, cache e abertura da fonte](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)
