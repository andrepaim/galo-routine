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

# Arquivo visual · Android pareado 1.0.0-rc.1

O aplicativo oficial com Firebase segue o visual da interface web original do Galo Stars e utiliza a barra inferior Hoje, Prêmios e Notícias. O guia oficial identifica os componentes compartilhados pela web e pelo Android. [Referência de design oficial](../docs/android/official-design.md)

Este documento registra a edição legada pareada **1.0.0-rc.1**. Hoje recebe a criança com as listras da camisa do Atlético, o saldo e as tarefas do dia. Cada tarefa enviada termina com um chute a gol. A tela identifica a tarefa e suas estrelas pendentes, e a aprovação da família credita o saldo. A manchete dá espaço a uma notícia real do Atlético, com autoria e data preservadas. [Abrir o guia visual em HTML](../docs/android/design-system.html)

| Hoje | Comemoração | Notícia | Prêmios |
| --- | --- | --- | --- |
| <a href="../screenshots/android/hoje.png"><img src="../screenshots/android/hoje.png" width="160" alt="Faixas marfim à direita da saudação a Bia, saldo disponível e tarefas do dia."></a> | <a href="../screenshots/android/celebracao.png"><img src="../screenshots/android/celebracao.png" width="160" alt="Gol, Golaço!, nome da tarefa, estrelas em aprovação e progresso do dia."></a> | <a href="../screenshots/android/manchete.png"><img src="../screenshots/android/manchete.png" width="160" alt="Manchete em marfim no fundo azul-noite, escudo CAM, fonte e data reais e ação de abrir a matéria."></a> | <a href="../screenshots/android/premios.png"><img src="../screenshots/android/premios.png" width="160" alt="Saldo, catálogo de prêmios, preços em estrelas e ações disponíveis."></a> |

As capturas mostram o aplicativo em emuladores com uma família de demonstração. Toque em uma imagem para ampliar.

| Revisões | Comprovante | Editar família | Extrato |
| --- | --- | --- | --- |
| <a href="../screenshots/android/revisoes.png"><img src="../screenshots/android/revisoes.png" width="160" alt="Resumo de hoje e fila de tarefas da família."></a> | <a href="../screenshots/android/nota-em-revisao.png"><img src="../screenshots/android/nota-em-revisao.png" width="160" alt="Nota da criança antes das ações de aprovação e devolução."></a> | <a href="../screenshots/android/cadastro.png"><img src="../screenshots/android/cadastro.png" width="160" alt="Nomes da família e fuso horário local."></a> | <a href="../screenshots/android/extrato.png"><img src="../screenshots/android/extrato.png" width="160" alt="Extrato com valores e saldo depois de cada operação."></a> |

## Cores e contraste

O Android usa a mesma composição nas preferências clara e escura do aparelho. Tinta preta sustenta Hoje e Prêmios. O azul-noite une a cena do gol, a tarefa enviada e a leitura da notícia. O marfim aparece no texto sobre o azul e nas superfícies da família. A troca de superfície determina a cor do texto. Os nomes abaixo correspondem aos recursos Android. Entre parênteses aparece o nome usado no Pronto.

| Uso | Fundo | Texto ou ícone sobre o fundo | Contraste do par |
| --- | --- | --- | --- |
| Páginas da família | `club_paper` (`primary`) · `#F4F0E5` | `club_ink` (`neutral`) · `#101110` | 16,6∶1 |
| Descrição e horário em papel | `club_paper` · `#F4F0E5` | `club_paper_muted` · `#5D584D` | 6,2∶1 |
| Painel de revisão ou gestão | `club_paper_panel` · `#FFFCF4` | `club_ink` · `#101110`, contorno `club_paper_rule` · `#DAD4C5` | 18,5∶1 |
| Texto sobre a barra ou a comemoração | `club_ink` · `#101110` | `club_paper` · `#F4F0E5` | 16,6∶1 |
| Destino selecionado | `club_ink_panel` (`surface`) · `#20211F` | `club_gold` (`accent`) · `#E7B849` | 8,7∶1 |
| Botão principal de conclusão e abertura da fonte | `club_gold` · `#E7B849` | `club_ink` · `#101110` | 10,2∶1 |
| Aviso de cache e ação secundária da família | `club_gold_pale` · `#F4E4B7` | `club_gold_dark` · `#694D0D` | 6,2∶1 |
| Fila da família em dia | `club_approved_pale` · `#DAE9DB` | `club_approved` · `#28583D` | 6,5∶1 |
| Falha | `club_warning_pale` · `#F9E1D7` | `club_warning` · `#862D21` | 7,0∶1 |
| Crédito da notícia e título “Golaço!” | `#0B1119` | `club_gold` · `#E7B849` | 10,2∶1 |
| Resumo da notícia | `#0B1119` | `#D3DDE4` | 13,7∶1 |
| Ticket de tarefa disponível | `club_ink_panel` · `#20211F` | `club_paper` · `#F4F0E5` | 14,2∶1 |
| Tarefa pendente | `club_ink_pending` · `#2A2418` | `club_gold` · `#E7B849` | 8,3∶1 |
| Tarefa aprovada | `club_ink_approved` · `#17281F` | `club_ink_approved_text` · `#A9DCB3` | 10,0∶1 |
| Tarefa devolvida | `club_ink_panel` · `#20211F` | `club_ink_warning` · `#FFB7A6` | 9,7∶1 |
| Texto auxiliar da tarefa enviada | `#172432` | `#D3DDE4` para a aprovação e `#BECBD5` para o progresso | 11,4∶1 |

Ícones inativos sobre a barra preta usam `club_ink_muted` (`secondary`, `#BEBBB0`). No tema Pronto, `border` é `#454640` para o contorno sobre tinta, `surface-muted` é `#30312D` e `danger` é `#FF928B` para fundo escuro. Os painéis escuros têm contorno `club_ink_rule` (`#424138`). Nas superfícies claras, `club_ticket_rule` (`#C4B595`) serve de divisória secundária. “Precisa refazer” usa salmão claro sobre tinta e pode vir acompanhado do motivo. Cada estado inclui texto. [Paleta Android](../android/app/src/main/res/values/club_colors.xml) · [Tema Android](../android/app/src/main/res/values/styles.xml) · [Estilos dos cartões](native.cue)

## Tipografia, escala e espaço

O APK usa famílias do próprio Android, disponíveis offline. A condensada dá presença ao placar e aos títulos. Na manchete esportiva, a condensada em 37 sp sustenta várias linhas sem competir com a fonte da notícia. Os nomes de tarefas e os controles mantêm a leitura familiar da fonte de interface.

| Elemento | Família e peso | Tamanho em sp |
| --- | --- | --- |
| Saudação de Hoje · saldo de Hoje e Prêmios · fração de progresso | `sans-serif-condensed`, 900 | 54 · 38 · 38 |
| Título da área da família · título de Prêmios · título de seção | `sans-serif-condensed`, 900 | 40 · 47 · 27 |
| Data e legenda do saldo no placar | `sans-serif-medium`, maiúsculas em pt-BR, espaçamento de 0,07 em | 12 |
| Nome da tarefa · descrição · horário e estado | `sans-serif-medium` no nome e no estado, `sans-serif` nos detalhes | 17 · 13 · 13 |
| Rótulo de botão · navegação inferior · abas da família | `sans-serif-medium` | 15 · 13 · 14 |
| “Golaço!” · tarefa enviada · valor em estrelas | `sans-serif-condensed`, negrito | 62 · 26 · 24 |
| Faixa “Notícias do Galo” · manchete real | `sans-serif-condensed`, negrito | 24 · 37 |
| Fonte e data · resumo | Sem serifa em negrito · sem serifa regular | 15 · 18 |

Usar **sp** para texto e **dp** para espaço, bordas e alvos de toque. Hoje e Prêmios têm margem lateral de 16 dp. As linhas de tarefas têm intervalo vertical de 7 dp e um contorno discreto de 1 dp. O campo ocupa a largura toda. O painel da tarefa, a faixa editorial, o título da notícia e a ação de abrir a fonte têm margens laterais de 22 dp. Na área da família, usar margem lateral de 20 dp e início de conteúdo a 16 dp.

As alturas de componentes com texto são mínimas. A página rola com texto ampliado, teclado aberto ou aparelho em paisagem. Com escala de fonte acima de 1,3× ou largura abaixo de 340 dp, as ações agrupadas da gestão e os controles da linha de tarefa passam para uma coluna. A manchete usa toda a altura necessária. Na revisão visual a 200%, conferir o fim da manchete, a data e o acesso às duas ações. [Componentes Android](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt) · [Registro das famílias no DivKit](../android/app/src/main/java/br/com/andrepaim/galoroutine/ProntoCards.kt)

## Componentes da rotina

| Componente | Composição e comportamento |
| --- | --- |
| Capa de Hoje | Arte abstrata da camisa listrada, a toda largura e com mínimo de 168 dp. Três faixas marfim, trama fina e um recorte diagonal ficam à direita. Manter a data local e o nome como texto na coluna preta à esquerda. Se o nome ultrapassar a largura da coluna, a saudação usa a largura inteira. Em telas com menos de 360 dp e fonte acima de 130%, a data também ganha toda a largura. A trama à direita recebe uma proteção escura para manter as letras legíveis. [Imagem da capa](../android/app/src/main/res/drawable-nodpi/matchday_stripes.webp) |
| Placar de saldo e progresso | Faixa escura a toda largura com duas áreas de largura igual, números marfim, estrela dourada e divisória sólida. Exibir o saldo aprovado e, abaixo dele, as estrelas em revisão. Exibir a fração de tarefas e a barra verde de 4 dp na segunda coluna. A contagem acessível anuncia “0 de 3 concluídas”, por exemplo. Com fonte ampliada as duas partes se empilham. |
| Linha de tarefa | Painel escuro com mínimo de 69 dp. O círculo aberto marca a tarefa disponível. Relógio e visto distinguem pendência e aprovação. O nome e o estado continuam legíveis junto ao símbolo. O valor acompanha o horário entre os detalhes da tarefa. O botão “Concluir” de 14 sp tem preenchimento dourado, texto em tinta e alvo mínimo de 48 dp e fica à direita ou abaixo dos detalhes com texto ampliado. A linha disponível aceita toque e o botão nomeia a tarefa para teclado e leitor de tela. |
| Etiqueta de estrelas | Número seguido de ★, texto de 13 sp, raio de 4 dp e preenchimento de 7 × 2 dp. Nos painéis escuros usar dourado sobre tinta com contorno. Na comemoração, dar ao valor real 24 sp em dourado, ao lado de “Aguardando aprovação”. |
| Painel de prêmio | Painel escuro com ícone de 42 dp, nome e descrição. O custo dourado e a ação “Pedir” com contorno ficam no mesmo painel, após uma divisória contínua. Em largura estreita ou texto ampliado, essa área passa para baixo dos detalhes. Com saldo e disponibilidade, usar “Pedir” para aprovação pela família ou “Resgatar” para a troca imediata. Um pedido pendente recebe “Pedido enviado”. Nos demais casos, mostrar “Saldo insuficiente” ou “Esgotada”. O histórico usa “Aguardando responsável”, “Entregue” e “Recusado”. |
| Ação principal | Botão nativo dourado com texto preto, alvo mínimo de 48 dp, raio de 8 dp, preenchimento de 13 × 6 dp. A ação secundária usa fundo transparente e mantém o alvo. O toque aplica uma onda escura sobre papel e uma onda clara sobre tinta. |
| Campos e avisos | Campo nativo de 16 sp com mínimo de 52 dp e rótulo associado. Opções e caixas de seleção têm mínimo de 48 dp. Mostrar erro junto ao campo e preservar a edição. A faixa offline informa “Sem conexão · mostrando o que está salvo”. |

### Estados de uma tarefa

| Situação | Como aparece | Ação |
| --- | --- | --- |
| Disponível para o dia e período | Painel escuro, horário, descrição quando presente e valor em estrelas | Concluir |
| Enviada | “Aguardando revisão”. Se a gravação ainda estiver no aparelho, “Aguardando sincronização” | Desfazer, enquanto for permitido modificar o dia |
| Aprovada | Fundo verde-escuro, marca de confirmação e “Aprovada” em verde-claro. As estrelas passam a integrar o saldo | Leitura |
| Devolvida pela família | “Precisa refazer”, com o motivo quando informado | Concluir de novo, enquanto o dia aceitar alterações |
| Dia salvo anterior ao dia atual ou período fechado | Nota informa o último dia salvo ou a necessidade de um período aberto | Consulta |

**Revisões.** Começar pela criança identificada por nome, saldo disponível e contagem de tarefas aprovadas hoje. Em seguida vêm os itens que precisam de decisão. Cada tarefa apresenta nome, data, valor e as ações “Aprovar” e “Recusar”. Os pedidos de prêmio têm “Entregar” e “Recusar”. A lista final reúne as tarefas do dia com o estado escrito de cada uma. No dia sem tarefas, “Gerenciar tarefas” leva à aba Rotina. [Painel e fila](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt)

**Rotina.** O resumo informa a quantidade de tarefas e prêmios ativos e a soma dos valores das tarefas ativas. A ação “Criar prêmios padrão” fica disponível quando o catálogo está sem prêmios ativos. Confirmar antes de inserir os quatro itens, com custos de 5, 8, 10 e 20 estrelas. Uma sugestão do Galo exibe custo e dados do jogo fornecidos pelo calendário. “Adicionar” abre o formulário para ajustar o prêmio antes de salvar. Uma sugestão presente no catálogo recebe “Adicionado ao catálogo”. [Administração da rotina](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

**Comprovante.** “Requer comprovante (foto/nota)” fica no editor de tarefas. Ao concluir a tarefa, a criança encontra nome, campo “Nota sobre a tarefa” e as ações “Enviar nota”, “Escolher foto” e “Cancelar”. A nota aceita até 500 caracteres e o campo exibe o erro se estiver vazio. A foto escolhida aparece inteira em uma prévia, com altura máxima de 360 dp e nome acessível ligado à tarefa. Só “Enviar foto” confirma. O recibo mostra “Comprovante salvo” com a contagem de tarefas registradas no dia. Hoje diferencia “Aguardando sincronização” do estado “Aguardando revisão” devolvido pelo servidor. Em Revisões, apresentar a nota ou o botão “Ver foto do comprovante” antes de “Aprovar”. [Entrada e prévia](../android/app/src/main/java/br/com/andrepaim/galoroutine/ProofDialogs.kt)

**Cadastro e extrato.** A área da família permite editar o nome do responsável, o nome da criança e o fuso horário. Erros aparecem junto ao campo e a tela conserva a edição. Em Prêmios, “Extrato de estrelas” mostra o saldo disponível e a data, o motivo, o valor e o saldo após cada movimento. [Cadastro e movimentações](../android/app/src/main/java/br/com/andrepaim/galoroutine/FamilyDialogs.kt)

**Períodos.** O cartão informa datas, estado, estrelas aprovadas, total possível e, quando conhecida, a meta para recompensa do período. As estrelas em revisão ficam separadas. Ao encerrar, exibir o resultado em texto e a mensagem registrada para aquele período. O encerramento preserva o saldo disponível. [Cálculo do orçamento e do resultado](../backend/src/services/periods.js)

## Navegação e ícones

A barra superior em tinta tem mínimo de 52 dp. Em Hoje e Prêmios a barra inferior distribui três destinos com larguras iguais quando os nomes cabem. Com fonte ampliada, a largura acompanha a palavra. Se os três nomes não couberem na mesma linha, a barra empilha os destinos. Cada um preserva alvo mínimo de 62 dp, ícone de 21 dp e rótulo de 13 sp. A seleção combina painel preenchido, traço superior de 26 × 2 dp, ícone e texto dourados e estado selecionado para acessibilidade. As ações da barra superior têm alvo de 48 × 48 dp.

| Recurso ou símbolo | Uso e tamanho | Nome anunciado |
| --- | --- | --- |
| `club_checklist` · lista marcada | Destino Hoje, 21 dp. Identifica as tarefas | Hoje |
| `club_prize` · taça | Destino Prêmios, 21 dp. Identifica os prêmios | Meus prêmios |
| `club_news` · jornal | Destino Notícias, 21 dp | Notícias do Galo |
| `club_family` · duas pessoas | Barra superior, 24 dp. Presente em aparelho com papel de responsável | Área dos responsáveis |
| `club_more` · três pontos | Barra superior, 24 dp. Abre as opções da tela | Mais opções |
| `club_back` · seta à esquerda | Barra superior, 24 dp. Na página Pronto o glifo ← tem 22 sp | Voltar para hoje ou Voltar para revisões |
| `club_star` · estrela | Saldos de Hoje e Prêmios, caixa de 23 dp | O número anuncia “1 estrela disponível” ou “12 estrelas disponíveis” |
| `club_open` · círculo, `club_clock` · relógio, `club_check` · visto | Disponível ou devolvida, em revisão e aprovada, respectivamente. Caixa de 27 dp com 3 dp de margem interna | O nome da ação ou o texto do estado acompanha o símbolo |
| `club_replay` · repetir a jogada | Ação secundária da notícia recebida após uma tarefa | Rever meu gol |
| `club_external` · abrir externamente | 20 dp à direita do botão de leitura | Ler notícia completa |

Os vetores `club_*` usam prancheta de 24 × 24 e recebem a cor do componente. As listas da criança usam um símbolo de estado junto do nome em texto. Ocultar da leitura os desenhos que repetem um rótulo. Nomear cada botão de lista com verbo e item, inclusive “Pedir: 30 min de videogame”. [Vetores Android](../android/app/src/main/res/drawable) · [Rótulos e plurais](../android/app/src/main/res/values/club_strings.xml)

**Área da família.** O ícone de pessoas leva ao PIN. Após o desbloqueio, a barra “Área da família” acompanha as abas Revisões, Rotina e Períodos. As três ocupam larguras iguais com alvo mínimo de 48 dp. A aba ativa tem fundo preto, texto marfim e raio de 9 dp. “Rotina” anuncia “Gerenciar rotina”. A seta de Rotina e Períodos volta às revisões. A saída para Hoje encerra a sessão de responsável. Comemoração e notícia usam sua própria composição, com uma única saída visível em cada tela. [Rotas e transições](program.cue) · [Montagem das barras](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

## O gol da criança

A bola, a rede e a luz devem parecer de um jogo de futebol. O palco usa o ângulo do atacante e a fotografia do estádio. A cena parte do topo e preenche a largura em retrato. O recorte acompanha a bola da esquerda até o canto da rede, onde o impacto move a malha. Em telas muito largas, o estádio cabe inteiro no quadro. A altura do palco é 286 dp em retrato comum e 240 dp em telas com menos de 720 dp de altura. Com a fonte acima de 130%, passa a 184 dp. Abaixo de 460 dp de altura, usa 140 dp em qualquer escala. Os dados aparecem como texto nativo abaixo da cena. [Imagem do estádio](../android/app/src/main/res/drawable-nodpi/night_goal_stadium.webp) · [Bola](../android/app/src/main/res/drawable-nodpi/night_match_ball.webp)

| Momento | O que aparece |
| --- | --- |
| Tarefa gravada | A cena começa no gramado com a bola em primeiro plano. O nome da tarefa, o aviso de aprovação, o progresso e o botão de avançar já estão legíveis. O chute sai aos 0,3 s. |
| Cerca de 1,03 s | A bola atinge a rede. “Golaço!”, o escudo e o valor em estrelas aparecem em 145 ms, sem deslocar os controles. A confirmação tátil acompanha o gol quando a preferência do aparelho permite. |
| Cerca de 2,2 s | A rede e a câmera se acomodam. O estado final permanece legível. |
| 2,8 s na configuração padrão | A manchete real da família abre. “Ver notícia do Galo” permite avançar a qualquer momento. O Android pode ampliar o prazo para leitura de texto e controles. |

Abaixo da cena, combinar “Golaço!” com o escudo de 36 dp. O painel `#172432` agrupa o nome, as estrelas em aprovação e o progresso quando conhecido. No último envio do dia, mostrar a contagem real com “Rotina do dia enviada!”. Ao ampliar o texto, permitir que a nota de aprovação fique em sua própria linha e que toda a composição role. Com animações desativadas, apresentar diretamente a imagem final. [Cena do jogo](../android/app/src/main/java/br/com/andrepaim/galoroutine/GoalScene.kt) · [Composição do painel](shell/screens/celebration.html) · [Temporizador e dados da tarefa](../android/app/src/main/java/br/com/andrepaim/galoroutine/MainActivity.kt)

O escudo CAM preserva a proporção original. A barra da marca infantil usa caixa de 32 dp, e a notícia usa 32 dp em marfim. Os cartões anunciam “Atlético Mineiro”. O ícone adaptativo usa recuo de 18% sobre `#F4C64E` e inclui a camada monocromática. [Escudo original](../frontend/public/atletico-badge.svg) · [Ícone adaptativo](../android/app/src/main/res/drawable/galo_icon.xml) · [Ícone temático](../android/app/src/main/res/drawable-v33/galo_icon.xml)

## Leitura esportiva

A leitura começa com “Voltar para hoje”, com altura mínima de 50 dp. A faixa azul de 56 dp alinha escudo e “Notícias do Galo” e termina num filete dourado de 2 dp. Em seguida, a manchete em marfim recebe a área principal da tela. Abaixo dela aparecem o nome da publicação e a data original, em dourado. O resumo ocupa o espaço necessário quando acrescenta informação. Usar 22 dp de margem para alinhar faixa, texto e botão da fonte. [Estrutura da matéria](shell/screens/news.html) · [Tipografia e cores](native.cue)

O botão principal “Ler notícia completa” abre a publicação quando há conexão e endereço HTTPS válido. A manchete salva conserva sua data e recebe “Salva no aparelho” no crédito durante a leitura offline. Após uma tarefa enviada, a ação secundária “Rever meu gol” repete a jogada e retorna à mesma matéria. O registro da tarefa, o histórico de leitura e o saldo são preservados no replay. A fila dá preferência às notícias inéditas e depois aos jogos futuros. Se as novidades acabarem, uma matéria real já aberta volta com fonte, data e o crédito “Já lida”. Se o aparelho ainda não tiver conteúdo para mostrar, a mensagem explica a situação e mantém a saída para Hoje. [Fluxo da matéria e do replay](program.cue) · [Controles Android](../android/app/src/main/java/br/com/andrepaim/galoroutine/RoutineViews.kt)
