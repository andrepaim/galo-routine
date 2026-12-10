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

Referência da edição Android **0.4.0-alpha.1**. Hoje é a capa de um programa de jogo do Atlético. Uma gravura do Galo acompanha a saudação e um ingresso destaca o saldo e o progresso do dia. A estrela celebra o envio de uma tarefa, e a aprovação da família credita o saldo. A manchete dá espaço a uma notícia real do Atlético, com autoria e data preservadas. [Abrir o guia visual em HTML](../docs/android/design-system.html)

| Hoje | Comemoração | Notícia | Prêmios |
| --- | --- | --- | --- |
| <a href="../screenshots/android/hoje.png"><img src="../screenshots/android/hoje.png" width="160" alt="Capa com o Galo ilustrado, saudação a Bia, ingresso de saldo e três tarefas em tinta preta."></a> | <a href="../screenshots/android/celebracao.png"><img src="../screenshots/android/celebracao.png" width="160" alt="Flâmula dourada com o escudo, Arrasou! e três estrelas. A tarefa enviada aparece abaixo."></a> | <a href="../screenshots/android/manchete.png"><img src="../screenshots/android/manchete.png" width="160" alt="Folha marfim com cabeçalho dourado, bola gravada, fonte e data reais e ação de abrir a matéria."></a> | <a href="../screenshots/android/premios.png"><img src="../screenshots/android/premios.png" width="160" alt="Saldo, catálogo de prêmios, preços em estrelas e ações disponíveis."></a> |

As quatro capturas mostram o aplicativo em emulador. Toque em uma delas para ampliar.

## Cores e contraste

O Android usa a mesma composição nas preferências clara e escura do aparelho. Tinta preta sustenta Hoje, Prêmios, as barras e a comemoração. O papel marfim destaca o ingresso de saldo, a folha de notícias e os controles da família. A troca de superfície determina a cor do texto. Os nomes abaixo correspondem aos recursos Android. Entre parênteses aparece o nome usado no Pronto.

| Uso | Fundo | Texto ou ícone sobre o fundo | Contraste do par |
| --- | --- | --- | --- |
| Folha editorial, ingresso de saldo e páginas da família | `club_paper` (`primary`) · `#F4F0E5` | `club_ink` (`neutral`) · `#101110` | 16,6∶1 |
| Descrição e horário em papel | `club_paper` · `#F4F0E5` | `club_paper_muted` · `#5D584D` | 6,2∶1 |
| Painel de revisão ou gestão | `club_paper_panel` · `#FFFCF4` | `club_ink` · `#101110`, contorno `club_paper_rule` · `#DAD4C5` | 18,5∶1 |
| Texto sobre a barra ou a comemoração | `club_ink` · `#101110` | `club_paper` · `#F4F0E5` | 16,6∶1 |
| Destino selecionado | `club_ink_panel` (`surface`) · `#20211F` | `club_gold` (`accent`) · `#E7B849` | 8,7∶1 |
| Botão principal, flâmula e cabeçalho editorial | `club_gold` · `#E7B849` | `club_ink` · `#101110` | 10,2∶1 |
| Aviso de cache e ação secundária da família | `club_gold_pale` · `#F4E4B7` | `club_gold_dark` · `#694D0D` | 6,2∶1 |
| Fila da família em dia | `club_approved_pale` · `#DAE9DB` | `club_approved` · `#28583D` | 6,5∶1 |
| Falha | `club_warning_pale` · `#F9E1D7` | `club_warning` · `#862D21` | 7,0∶1 |
| Crédito da notícia | `club_paper` · `#F4F0E5` | `#645027` | 6,8∶1 |
| Resumo da notícia | `club_paper` · `#F4F0E5` | `#3F403B` | 9,2∶1 |
| Ticket de tarefa disponível | `club_ink_panel` · `#20211F` | `club_paper` · `#F4F0E5` | 14,2∶1 |
| Tarefa pendente | `club_ink_pending` · `#2A2418` | `club_gold` · `#E7B849` | 8,3∶1 |
| Tarefa aprovada | `club_ink_approved` · `#17281F` | `club_ink_approved_text` · `#A9DCB3` | 10,0∶1 |
| Tarefa devolvida | `club_ink_panel` · `#20211F` | `club_ink_warning` · `#FFB7A6` | 9,7∶1 |
| Texto auxiliar na comemoração | `club_ink` · `#101110` | `club_ink_muted` · `#BEBBB0` | 9,8∶1 |

Ícones inativos sobre a barra preta usam `club_ink_muted` (`secondary`, `#BEBBB0`). No tema Pronto, `border` é `#454640` para o contorno sobre tinta, `surface-muted` é `#30312D` e `danger` é `#FF928B` para fundo escuro. Os bilhetes escuros têm contorno `club_ink_rule` (`#424138`). A perfuração do ingresso claro usa `club_ticket_rule` (`#C4B595`). “Precisa refazer” usa salmão claro sobre tinta e pode vir acompanhado do motivo. Cada estado inclui texto. [Paleta Android](../android/app/src/main/res/values/club_colors.xml) · [Tema Android](../android/app/src/main/res/values/styles.xml) · [Estilos dos cartões](native.cue)

## Tipografia, escala e espaço

O APK usa famílias do próprio Android, disponíveis offline. A condensada dá presença ao placar e aos títulos. A serifa identifica imediatamente o texto jornalístico. Os nomes de tarefas e os controles mantêm a leitura familiar da fonte de interface.

| Elemento | Família e peso | Tamanho em sp |
| --- | --- | --- |
| Saudação de Hoje · saldo de Hoje e Prêmios · fração de progresso | `sans-serif-condensed`, 900 | 54 · 38 · 38 |
| Título da área da família · título de Prêmios · título de seção | `sans-serif-condensed`, 900 | 40 · 47 · 27 |
| Data e legenda do saldo no placar | `sans-serif-medium`, maiúsculas em pt-BR, espaçamento de 0,07 em | 12 |
| Nome da tarefa · descrição · horário e estado | `sans-serif-medium` no nome e no estado, `sans-serif` nos detalhes | 17 · 13 · 13 |
| Rótulo de botão · navegação inferior · abas da família | `sans-serif-medium` | 15 · 13 · 14 |
| “Arrasou!” · nome da tarefa · estrelas da flâmula | `sans-serif-condensed`, negrito | 54 · 29 · 38 |
| Cabeçalho “Notícias do Galo” · manchete | Condensada em negrito · `serif` em negrito | 33 · 33 |
| Fonte e data · resumo | Sem serifa em negrito · sem serifa regular | 15 · 18 |

Usar **sp** para texto e **dp** para espaço, bordas e alvos de toque. Hoje e Prêmios têm margem lateral de 16 dp. Os bilhetes têm intervalo vertical de 7 dp, contorno de 1 dp e raio de 6 dp. A flâmula recebe margem de 24 dp e largura máxima de 400 dp. A notícia tem moldura preta externa de 14 dp e margem interna de 20 dp, inclusive no trecho nativo com o botão de leitura. Na área da família, usar margem lateral de 20 dp e início de conteúdo a 16 dp.

As alturas de componentes com texto são mínimas. A página rola com texto ampliado, teclado aberto ou aparelho em paisagem. Com escala de fonte acima de 1,3× ou largura abaixo de 340 dp, as ações agrupadas da gestão e os controles da linha de tarefa passam para uma coluna. A manchete usa toda a altura necessária. Na revisão visual a 200%, conferir o fim da manchete, a data e o acesso às duas ações. [Componentes Android](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt) · [Registro das famílias no DivKit](../android/app/src/main/java/br/com/andrepaim/galoroutine/ProntoCards.kt)

## Componentes da rotina

| Componente | Composição e comportamento |
| --- | --- |
| Capa de Hoje | Gravura alvinegra e dourada a toda largura, mínimo de 168 dp. Data local e saudação pessoal ocupam a coluna esquerda. A arte mantém a cabeça do Galo à direita e a altura cresce com o texto. |
| Ingresso de saldo e progresso | Papel marfim com dois canhotos de largura igual, unidos por perfuração vertical. Exibir o saldo aprovado e, abaixo dele, as estrelas em revisão. Exibir a fração de tarefas e a barra de 4 dp no segundo canhoto. A contagem acessível anuncia “0 de 3 concluídas”, por exemplo. Com fonte ampliada as duas partes se empilham. |
| Linha de tarefa | Bilhete escuro com friso à esquerda, mínimo de 69 dp. O emoji ocupa uma caixa de 35 dp, ou 42 dp com controles empilhados. O valor acompanha o horário entre os detalhes da tarefa. O botão de 14 sp tem contorno dourado escuro, alvo mínimo de 48 dp e fica à direita ou abaixo dos detalhes com texto ampliado. A linha disponível aceita toque e o botão nomeia a tarefa para teclado e leitor de tela. |
| Etiqueta de estrelas | Número seguido de ★, texto de 13 sp, raio de 4 dp e preenchimento de 7 × 2 dp. Nos bilhetes escuros usar dourado sobre tinta com contorno. Na flâmula, destacar a quantidade real em 38 sp sobre um retângulo preto. |
| Painel de prêmio | Bilhete escuro com ícone de 42 dp, nome e descrição. O canhoto dourado claro reúne o custo e a ação. Em largura estreita ou texto ampliado, a perfuração passa para a horizontal e o canhoto fica embaixo. Mostrar “Pedir” quando houver saldo e disponibilidade. Nos demais casos, mostrar “Saldo insuficiente” ou “Esgotada”. O histórico usa “Aguardando responsável”, “Entregue” e “Recusado”. |
| Ação principal | Botão nativo dourado com texto preto, alvo mínimo de 48 dp, raio de 8 dp, preenchimento de 13 × 6 dp. A ação secundária usa fundo transparente e mantém o alvo. O toque aplica uma onda escura sobre papel e uma onda clara sobre tinta. |
| Campos e avisos | Campo nativo de 16 sp com mínimo de 52 dp e rótulo associado. Opções e caixas de seleção têm mínimo de 48 dp. Mostrar erro junto ao campo e preservar a edição. A faixa offline informa “Sem conexão · mostrando o que está salvo”. |

### Estados de uma tarefa

| Situação | Como aparece | Ação |
| --- | --- | --- |
| Disponível para o dia e período | Bilhete escuro, horário, descrição quando presente e valor em estrelas | Concluir |
| Enviada | “Aguardando revisão”. Se a gravação ainda estiver no aparelho, “Aguardando sincronização” | Desfazer, enquanto for permitido modificar o dia |
| Aprovada | Fundo verde-escuro, marca de confirmação e “Aprovada” em verde-claro. As estrelas passam a integrar o saldo | Leitura |
| Devolvida pela família | “Precisa refazer”, com o motivo quando informado | Concluir de novo, enquanto o dia aceitar alterações |
| Dia salvo anterior ao dia atual ou período fechado | Nota informa o último dia salvo ou a necessidade de um período aberto | Consulta |

Na revisão, cada item mostra nome e estrelas. As tarefas trazem a data e as ações “Aprovar” e “Recusar”. Os pedidos de prêmio trazem “Entregar” e “Recusar”. Após aprovação, a criança encontra o novo saldo em Hoje. [Linhas, prêmios e revisão](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt)

## Navegação e ícones

A barra superior em tinta tem mínimo de 52 dp. Em Hoje e Prêmios a barra inferior distribui três destinos com larguras iguais, alvo mínimo de 62 dp, ícone de 21 dp e rótulo de 13 sp. A seleção combina painel preenchido, traço superior de 26 × 2 dp, ícone e texto dourados e estado selecionado para acessibilidade. As ações da barra superior têm alvo de 48 × 48 dp.

| Recurso ou símbolo | Uso e tamanho | Nome anunciado |
| --- | --- | --- |
| `club_checklist` · lista marcada | Destino Hoje, 21 dp. Alternativa ao emoji de tarefa | Hoje |
| `club_prize` · taça | Destino Prêmios, 21 dp. Alternativa ao emoji de prêmio | Meus prêmios |
| `club_news` · jornal | Destino Notícias, 21 dp | Notícias do Galo |
| `club_family` · duas pessoas | Barra superior, 24 dp. Presente em aparelho com papel de responsável | Área dos responsáveis |
| `club_more` · três pontos | Barra superior, 24 dp. Abre as opções da tela | Mais opções |
| `club_back` · seta à esquerda | Barra superior, 24 dp. Na página Pronto o glifo ← tem 22 sp | Voltar para hoje ou Voltar para revisões |
| `club_star` · estrela | Saldos de Hoje e Prêmios, caixa de 23 dp | O número anuncia “1 estrela disponível” ou “12 estrelas disponíveis” |
| `club_check` · visto | Substitui o emoji da tarefa aprovada. Ocupa a caixa do ícone com 5 dp de margem interna | O texto “Aprovada” comunica o estado |
| `club_external` · abrir externamente | 20 dp à direita do botão de leitura | Ler notícia completa |

Os vetores `club_*` usam prancheta de 24 × 24 e recebem a cor do componente. O emoji escolhido pela família tem 19 sp e acompanha o nome em texto. Ocultar da leitura os desenhos que repetem um rótulo. Nomear cada botão de lista com verbo e item, inclusive “Pedir: 30 min de videogame”. [Vetores Android](../android/app/src/main/res/drawable) · [Rótulos e plurais](../android/app/src/main/res/values/club_strings.xml)

**Área da família.** O ícone de pessoas leva ao PIN. Após o desbloqueio, a barra “Área da família” acompanha as abas Revisões, Rotina e Períodos. As três ocupam larguras iguais com alvo mínimo de 48 dp. A aba ativa tem fundo preto, texto marfim e raio de 9 dp. “Rotina” anuncia “Gerenciar rotina”. A seta de Rotina e Períodos volta às revisões. A saída para Hoje encerra a sessão de responsável. Comemoração e notícia usam sua própria composição, com uma única saída visível em cada tela. [Rotas e transições](program.cue) · [Montagem das barras](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

## Escudo, capa e flâmula

- **Escudo CAM.** Manter a proporção original. O cabeçalho de marca infantil usa caixa de 32 dp com margem interna de 4 dp em dourado claro. Usar 48 dp na flâmula e 30 dp na notícia. Os dois cartões anunciam “Atlético Mineiro”. O ícone adaptativo usa recuo de 18% sobre `#F4C64E` e inclui a camada monocromática para o ícone temático. [Escudo dos cartões](../frontend/public/atletico-badge.svg) · [Ícone adaptativo](../android/app/src/main/res/drawable/galo_icon.xml) · [Variante temática](../android/app/src/main/res/drawable-v33/galo_icon.xml)
- **Galo de capa.** A ilustração gerada de 1440 × 480 px combina a textura de serigrafia com a silhueta do galo em ouro e marfim. Alinhar a ilustração à direita e compor nome e data como texto nativo à esquerda. A altura da arte acompanha a capa e preserva o espaço de leitura quando a fonte cresce. [Gravura WebP](../android/app/src/main/res/drawable-nodpi/terrace_rooster.webp) · [Recorte da capa, frisos e perfurações](../android/app/src/main/java/br/com/andrepaim/galoroutine/ProgrammeDrawables.kt)
- **Flâmula da criança.** Um cordão trançado prende o varão de madeira. O tecido dourado traz o escudo, “Arrasou!” e o valor real da tarefa. As três listras acompanham a ponta bordada. O alto mede 52 dp e a ponta, 62 dp. O corpo se adapta ao tamanho do texto. Centralizar a comemoração na vertical quando couber na tela. Em conteúdo mais alto, permitir rolagem a partir do topo. Abaixo da flâmula, mostrar “Tarefa enviada”, nome e “As estrelas aguardam aprovação”. O botão marfim “Ver notícia do Galo” tem altura mínima de 52 dp e raio de 28 dp. [Cordão e varão](shell/art/flamula-cordao.svg) · [Trama](shell/art/flamula-tecido.svg) · [Ponta e franja](shell/art/flamula-ponta.svg) · [Composição acessível](shell/screens/celebration.html)
- **Movimento e tempo de leitura.** A confirmação tátil acompanha o registro da tarefa quando o aparelho permite. Ao abrir a comemoração, a composição parte de −1,6° e −12 dp no eixo vertical e se acomoda em 300 ms. A animação respeita a preferência do sistema. A manchete abre após 1,8 s na configuração padrão. O tempo recomendado pelo Android para leitura de texto e controles amplia esse intervalo quando necessário. A criança também pode avançar imediatamente. [Transição e temporizador](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

## Folha editorial

Colocar “Voltar para hoje” no alto da página em tinta, com altura mínima de 52 dp. A folha marfim fica recuada 14 dp de cada borda. Seu cabeçalho dourado traz o escudo CAM com “Notícias do Galo” à esquerda e uma gravura de bola antiga à direita. Essa bola identifica a seção esportiva e permanece fora da leitura do TalkBack. O crédito, com publicação e data, abre a área de texto. A manchete em serifa vem 12 dp depois do crédito e o resumo, quando presente, 15 dp depois da manchete. [Gravura da seção](shell/art/bola-gravura.svg) · [Hierarquia da matéria](shell/screens/news.html) · [Medidas e cores DivKit](native.cue)

Preservar manchete, publicação, data original e resumo do feed da família. Ocultar o resumo quando vazio ou quando apenas repete o título. A matéria salva ganha “Salva no aparelho” no crédito durante a leitura offline. Quando houver endereço HTTPS e conexão, continuar a mesma folha com o botão dourado “Ler notícia completa” e rematar sua borda inferior com um corte serrilhado. Quando o cache estiver vazio ou todas as manchetes já tiverem sido vistas, o texto explica a situação e a saída para Hoje continua acessível. [Conteúdo, cache e abertura da fonte](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt) · [Botão e acabamento da folha](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt)
