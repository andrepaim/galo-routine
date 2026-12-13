---
colors:
  primary: "#F6F4EE"
  secondary: "#B4B2AB"
  accent: "#FFC72C"
  danger: "#FF7A6B"
  neutral: "#0C0C0D"
  surface: "#18181A"
  border: "#232326"
  surface-muted: "#232326"
  pitch: "#0C0C0D"
  raised: "#232326"
  chalk: "#F6F4EE"
  chalk-ink: "#55534D"
  chalk-track: "#D9D6CC"
  mist: "#B4B2AB"
  ash: "#8F8D86"
  gold: "#FFC72C"
  gold-edge: "#B07C00"
  gold-ink: "#1A1400"
  gold-soft: "#E0B64A"
  gold-soft-border: "#B8922A"
  button-secondary: "#2C2C30"
  button-secondary-edge: "#1B1B1E"
dark:
  primary: "#F6F4EE"
  secondary: "#B4B2AB"
  accent: "#FFC72C"
  danger: "#FF7A6B"
  neutral: "#0C0C0D"
  surface: "#18181A"
  border: "#232326"
  surface-muted: "#232326"
  pitch: "#0C0C0D"
  raised: "#232326"
  chalk: "#F6F4EE"
  chalk-ink: "#55534D"
  chalk-track: "#D9D6CC"
  mist: "#B4B2AB"
  ash: "#8F8D86"
  gold: "#FFC72C"
  gold-edge: "#B07C00"
  gold-ink: "#1A1400"
  gold-soft: "#E0B64A"
  gold-soft-border: "#B8922A"
  button-secondary: "#2C2C30"
  button-secondary-edge: "#1B1B1E"
rounded:
  sm: "14px"
  md: "16px"
  card: "20px"
  hero: "24px"
  sheet: "28px"
  full: "999px"
type:
  display: "44px"
  leading-display: "50px"
  title: "24px"
  leading-title: "28px"
  subtitle: "22px"
  leading-subtitle: "28px"
  body: "16px"
  leading-body: "20px"
  lead: "15px"
  leading-lead: "22px"
  caption: "13px"
  leading-caption: "18px"
shell:
  nav: tabbar
---

# Visual do Galo Stars · dia de jogo

Este arquivo é a fonte do design do aplicativo Android e do site. As cores acima geram `generated-spark/design.json`, que o `frontend/tailwind.config.js` lê para os nomes `pitch`, `surface`, `raised`, `chalk`, `mist`, `ash`, `gold`, `secondary` e `danger`. Os componentes ficam em `frontend/src/official/ui/`, montados pelos dois clientes. [Referência das telas](../docs/android/official-design.md) · [Medidas e estados](../docs/android/redesign-instructions.md)

O visual usa preto, branco e um único dourado, a listra da camisa e ícones desenhados no lugar dos emojis da interface. Os emojis de tarefas e prêmios são conteúdo da família e sempre ficam dentro de um bloco. A aparência não muda com o tema claro ou escuro do aparelho, por isso `dark` repete as mesmas cores.

## Cores

| Nome | Valor | Uso |
| --- | --- | --- |
| `pitch` (`neutral`) | `#0C0C0D` | Fundo da página, barra inferior, barras do sistema e abertura |
| `surface` | `#18181A` | Cartões e folhas |
| `raised` (`border`, `surface-muted`) | `#232326` | Blocos de emoji, linhas de menu, trilhas de progresso e contorno de tarefa concluída |
| `chalk` (`primary`) | `#F6F4EE` | Texto, cartão do dia, listras e disco do escudo |
| `chalk-ink` · `chalk-track` | `#55534D` · `#D9D6CC` | Texto e trilha sobre o cartão claro do dia |
| `mist` (`secondary`) | `#B4B2AB` | Texto secundário (8,4∶1 sobre `surface`) |
| `ash` | `#8F8D86` | Texto de apoio a partir de 13 px (5,3∶1 sobre `surface`) |
| `gold` (`accent`) | `#FFC72C` | Estrelas, ação principal e aba ativa |
| `gold-edge` · `gold-ink` | `#B07C00` · `#1A1400` | Borda inferior do botão dourado · texto e ícones sobre o dourado (11,8∶1) |
| `gold-soft` · `gold-soft-border` | `#E0B64A` · `#B8922A` | Estados pendentes, como Aguardando e Pedido! |
| `button-secondary` · `button-secondary-edge` | `#2C2C30` · `#1B1B1E` | Botão secundário e sua borda inferior (`secondary` no Tailwind) |
| `danger` | `#FF7A6B` | Mensagens de erro e a ação Recusar do responsável (7,7∶1 sobre `pitch`) |

Não há verde, azul nem degradês, exceto a listra da camisa e o brilho da comemoração. Dourado preenchido significa conquistado ou toque aqui. Contorno dourado significa a conquistar.

## Tipografia

As fontes vão empacotadas, porque a WebView do Android bloqueia a rede: Nunito Variable (`display`) para textos e Barlow Condensed (`score`) para números de estrelas e rótulos em maiúsculas. A raiz usa `display` com peso 700.

| Papel | Fonte | Tamanho / linha | Peso |
| --- | --- | --- | --- |
| Palavra da comemoração (`display`) | display | 44 / 50 | 900 |
| Título da tela, como “Oi, Vitor!” (`title`) | display | 24 / 28 | 900 |
| Manchete e título de folha (`subtitle`) | display | 22 / 28 | 900 |
| Nomes de tarefas e prêmios, botões (`body`) | display | 16 / 20 | 800 |
| Texto de leitura (`lead`) | display | 15 / 22 | 600 |
| Horário, estado e data (`caption`) | display | 13 / 18 | 700 |
| Números de estrelas | score | 20–36 | 700 |
| Rótulos em maiúsculas | score | 13–16, espaçamento 0,1–0,14 em | 700 |

## Forma e toque

Blocos de emoji usam raio de 14 px (`sm`), botões 16 (`md`), cartões e linhas 20 (`card`), o cartão do dia e o da notícia 24 (`hero`) e folhas 28 nos cantos superiores (`sheet`). Cartões não têm contorno: a profundidade vem de `pitch`, `surface` e `raised`. Todo alvo de toque tem pelo menos 44 px de altura.

Os botões têm três níveis com a mesma forma. O principal é dourado com borda inferior `gold-edge` de 4 px; o secundário usa `button-secondary` com borda `button-secondary-edge`; o terciário é só texto. Ao pressionar, o botão desce 3 px e a borda passa a 1 px.

## Navegação

A barra inferior (`tabbar`) mantém Hoje, Prêmios e Notícias nessa ordem, com ícones desenhados. O item ativo tem uma pílula dourada atrás do ícone. O escudo no topo abre Conta e opções, com Área dos pais, Meu progresso, Atualizar e Sair.
