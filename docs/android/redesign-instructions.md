# Galo Stars redesign: implementation instructions

Status: adopted in `1.0.0-spark.6`. [What each screen does now](official-design.md). Visual reference (review of the current app, seven playable screens, visual system): https://claude.ai/artifact/2YfjJXD8ppabCxiM12uLU6

The direction is "the matchday kit": black, white and one gold, a jersey-stripe motif, a drawn icon set instead of emoji, and a celebration that bursts instead of hopping. Navigation (Hoje, Prêmios, Notícias), the one-tap task flow, the data contract and all Portuguese copy stay as they are unless a section below says otherwise.

## 1. Decision: a fork of the official UI

**This replaced the "official product design" rule.** `CLAUDE.md` and `docs/android/official-design.md` now describe the matchday design.

**The official UI is a fork; the shared components are not edited.** `components/child/*`, `components/galo/*` and `original/navigation.css` are also rendered by the original-design demo through `pages/Child.tsx`, and `frontend/e2e-original/child.spec.ts` pixel-diffs that demo against commit `f71cc42` (limit 0.1%). Any restyle of those files fails that suite.

- The new components live in `frontend/src/official/ui/` and are imported by `official/App.tsx`, `official/AuthScreen.tsx` and the parent screens. They import nothing from `frontend/src/components/`.
- Both Firebase clients (the Android WebView and `spark-web`) mount `official/App.tsx`, so both get the redesign from one change.
- The original demo stays pixel-identical, so `frontend/e2e-original/*` keeps passing untouched. The legacy site and its `frontend/e2e/*` suite were removed with the server; the demo still renders the old components.

Restyling the shared components in place would mean retiring or re-baselining `e2e-original`.

## 2. Tokens

The official palette is declared in `pronto/DESIGN.md` and reaches `frontend/tailwind.config.js` through `pronto/generated-spark/design.json`; change a colour there and run `pronto/generate.py`. Do not change the existing `star-gold`, `card-bg`, `galo-black`, … values in the Tailwind config: the original-design demo uses them.

| Token | Value | Use | Replaces in the official UI |
| --- | --- | --- | --- |
| `pitch` | `#0C0C0D` | Page ground, nav bar, system bars, splash | `#1A1A1A`, `#101110`, `#111827`, `#111` |
| `surface` | `#18181A` | Cards, sheets | `#2A2A2A` |
| `raised` | `#232326` | Emoji tiles, menu rows, progress tracks, done-row border | `#444` borders |
| `chalk` | `#F6F4EE` | Text, hero card, stripes, crest disc | `#FFFFFF` |
| `mist` | `#B4B2AB` | Secondary text (8.4:1 on surface) | `#B0B0B0`, `#9ca3af` |
| `ash` | `#8F8D86` | Meta text, 13 px and up (5.3:1 on surface) | `#707070`, `#4b5563`, `gray-500` |
| `gold` | `#FFC72C` | Stars, primary action, active tab | `#FFD700`, `#FC0`, `#E7B849`, the `#FFA500` gradient |
| `gold-edge` | `#B07C00` | Bottom edge of gold buttons | `star-gold-dark` |
| `gold-ink` | `#1A1400` | Text and icons on gold (11.8:1) | `galo-black` on gold |
| `gold-soft` | `#E0B64A` / border `#B8922A` | Pending ("aguardando", "Pedido!") | `⏳`, `star-gold/10` |
| `secondary` | `#2C2C30`, edge `#1B1B1E` | Secondary button | `#333` / `#999` |
| `danger` | `#FF7A6B` | Error messages and the parent's "recusar" action only (7.7:1 on pitch) | `accent-red` `#E63946` |

Rules: no green, no blue, no gradients except the jersey stripe (`repeating-linear-gradient(90deg, chalk 0 Npx, pitch Npx 2Npx)`) and the celebration glow. Gold fill means "earned" or "tap this"; gold outline means "to earn".

Shape: cards and rows `border-radius: 20px`; hero card and news card 24; sheets `28px 28px 0 0`; buttons 16; emoji tiles 14 (44 px tile) or 16 (52 px tile). Cards have no border; depth comes from pitch → surface → raised. Every tap target is at least 44 px high.

Buttons (three levels, one shape): primary gold with `box-shadow: 0 4px 0 gold-edge`; secondary `#2C2C30` with `0 4px 0 #1B1B1E`; tertiary text-only. On `:active`, `transform: translateY(3px)` and the shadow shrinks to 1 px. Heights 56 (sheet actions), 52 (card action), 44 (inline "Resgatar").

## 3. Fonts

The WebView blocks the network (`blockNetworkLoads = true`, CSP `font-src 'self' data:`), so fonts must be bundled. `vite.official.config.ts` has `publicDir: false`; import the fonts from source so Vite emits them under `dist-official/assets`.

```sh
npm --prefix frontend i @fontsource-variable/nunito @fontsource/barlow-condensed
```

`frontend/src/official/theme.css`, imported by `official/mount.tsx` after `index.css`, declares `@font-face` rules for the `latin` subset files only, to keep the APK small: `@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2` as `Nunito Variable` (weights 200–1000) and `@fontsource/barlow-condensed/files/barlow-condensed-latin-{600,700}-normal.woff2` as `Barlow Condensed`. Tailwind `fontFamily` has `display: ['Nunito Variable', 'Segoe UI', 'system-ui', 'sans-serif']` and `score: ['Barlow Condensed', 'Arial Narrow', 'sans-serif']`.

| Role | Face | Size / line | Weight |
| --- | --- | --- | --- |
| Celebration word | display | 44 / 50 | 900 |
| Screen title ("Oi, Vitor!") | display | 24 / 28 | 900 |
| Headline, sheet title | display | 22 / 28 | 900 |
| Task and reward names, buttons | display | 16 / 20 | 800 |
| Reading text (news summary) | display | 15 / 22 | 600 |
| Meta (time, status, date) | display | 13 / 16–18 | 700 |
| Star numbers (`20`, `+4`, `3/8`) | score | 20–36 | 700 |
| Caps labels ("TAREFAS DE HOJE") | score | 13–16, tracking 0.1–0.14em | 700 |

Set the root of the official app to `font-family: display; font-weight: 700` and its background to `pitch` in `theme.css`. `index.css` sets the body to `#1A1A1A` for the legacy site, so override it only inside the official entry.

## 4. Icons

Create `frontend/src/official/ui/Icon.tsx`: one component, `viewBox="0 0 24 24"`, `fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"`, `aria-hidden` by default. The star is the only filled icon.

| Name | Path data | Replaces |
| --- | --- | --- |
| `today` | `M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5M11.5 6.5h9M11.5 12.5h9M11.5 18.5h9` | filled nav glyph |
| `trophy` | `M8 4h8v5a4 4 0 0 1-8 0zM8 5.5H5V7a3 3 0 0 0 3 3M16 5.5h3V7a3 3 0 0 1-3 3M12 13v4M8.5 20h7M9.5 17h5` | filled nav glyph, 🏆 |
| `news` | `M4 5h12v14H6a2 2 0 0 1-2-2zM16 9h4v8a2 2 0 0 1-2 2h-2M7.5 9h5v3.5h-5zM7.5 15.5h5` | filled nav glyph |
| `star` (filled) | `M12 2.5l2.94 5.96 6.58.96-4.76 4.64 1.12 6.55L12 17.52l-5.88 3.09 1.12-6.55L2.48 9.42l6.58-.96z` | ⭐, ★ |
| `check` | `M5 12.5l4.5 4.5L19 7.5` | ✅ |
| `clock` | circle `cx=12 cy=12 r=9` + `M12 7v5l3 2` | ⏳ |
| `refresh` | `M20 12a8 8 0 1 1-2.6-5.9M20 4v4h-4` | "Atualizar" link |
| `lock` | rect `x=5 y=11 w=14 h=9 rx=2` + `M8 11V8a4 4 0 0 1 8 0v3` | grey disabled button |
| `external` | `M8 16L17 7M9 7h8v8` | "→" |
| `chevron` | `M9 6l6 6-6 6` | ▲ ▼ |
| `logout` | `M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9` | "Sair" link |
| `gift` | `M4 11h16v9H4zM3 7h18v4H3zM12 7v13M12 7c-1-3-5-3.5-5-1s3 1 5 1zM12 7c1-3 5-3.5 5-1s-3 1-5 1z` | 🎁, reward without emoji |

`Icon.tsx` also has `plus`, `close`, `back` and `calendar`, used by the parent tools and the declined reward state.

Star amounts outside the coins and the balance pill use `StarAmount.tsx`: the star icon and the number in `score` gold (or gold-ink on a gold fill), with the unit ("1 estrela", "5 estrelas") shown or kept for screen readers only.

Emoji policy: remove every emoji used as interface (🐔 ✅ ⭐ 🎁 🎉 ⏳ 🏆 📝 and the ▲▼ glyphs). Keep `task.emoji` and `reward.emoji`, which are the family's own content, and always render them inside a tile (`raised` background, fixed size, centred). Fallbacks: `today` icon for a task without emoji, `gift` for a reward without one.

Crest: one treatment everywhere, the black crest SVG on a `chalk` disc (44 px in the header, 32 px in the headline sheet, 132 px with a 4 px gold ring on sign-in). Drop `GaloBadge`'s `invert` and `glow` variants and its star glyph from the official UI.

## 5. Screens

All paths are under `frontend/src/official/ui/` unless noted. Keep every string that a test reads (section 8 lists them).

### 5.1 Header (`AppHeader.tsx`, all three tabs)

- Left: crest disc as a `<button aria-label="Conta e opções">` that opens the account sheet (5.8).
- Middle: title and subtitle per tab: Hoje → `labels.todayHeadline` or `Oi, {first name}!` over the date; Prêmios → "Prêmios" over "Troque suas estrelas"; Notícias → "Notícias" over "Direto do Galo".
- Right: balance pill, 44 px high, `rgba(255,199,44,.14)` fill, 1.5 px gold border, star icon, number in `score` 26 px. Keep `aria-label="{labels.todayBalance || 'Saldo de estrelas'}: {n}"` and the `formatStars` abbreviation.
- Remove the hen. In the official app `onMascotTap` is never passed, so it is dead decoration.
- Date: delete the `capitalize` class. `Intl.DateTimeFormat('pt-BR')` already returns "sexta-feira, 11 de dezembro"; the class turned it into "Sexta-Feira, 11 De Dezembro".

### 5.2 Hoje (`TodayHero.tsx`, `TaskRow.tsx`)

- Replace the collapsible "Tarefas de Hoje (3/8)" header with a hero card: `chalk` background, 116 px high, radius 24. Left, a 72 px progress ring (track `#D9D6CC`, progress `pitch`, 8 px stroke, round cap, `finished/total` in `score` 24). Middle, the caps label `labels.todayTasks` ("Tarefas de hoje"), then "Faltam N" (900, 26 px) and "para fechar o dia"; with one left, "Falta 1"; with none, "Dia completo!" and "Golaço, {name}!". Right, a 70 px block of 10 px black stripes bleeding off the edge. Text on chalk uses `pitch` and `#55534D` (7:1).
- The list is always open. Remove the collapse state.
- Remove the rewards preview from Hoje (`ChildRewards` with `rewardsOnly={false}`); rewards have their own tab.
- Task row: `surface`, min-height 68, padding `10px 12px`, radius 20, 2 px transparent border. Emoji tile 44 px, name 16/20 800, meta line 13 px, star coin 44 px on the right.

| `task.status` | Row | Meta line | Coin |
| --- | --- | --- | --- |
| `pending` or none, first available one | 2 px gold border | time + gold caps tag "Próxima" | 2 px gold outline, `+N` in gold |
| `pending` or none | no border | time | 2 px gold outline, `+N` in gold |
| `rejected` | no border | `refresh` icon + "Pode enviar novamente" in chalk | gold outline |
| `submitted` | no border, disabled | `clock` icon + "Aguardando aprovação" in mist | 2 px dashed `#B8922A`, `+N` in `#E0B64A` |
| `done` | transparent with 2 px `raised` border, tile at 55% opacity, name in mist | `check` icon + "Concluída" | solid gold, `+N` in gold-ink |
| no `day` (not submittable) | 60% opacity, disabled | "Envio indisponível" | outline in `ash` |

  In the old `ChildRoutine.tsx` these status labels were `sr-only`, so "submitted" and "done" looked identical. They are now visible text and part of the accessible name.
- The whole row stays one `<button>`; the coin is the visual affordance. Rows that cannot be sent (`submitted`, `done`, no `day`, or while a submission is in flight) are disabled buttons, so their state stays in the accessible name and the row keeps its role across updates. Actionable rows have the pressed state from section 2.
- Empty day: keep "Dia Livre!" and its sentence, on a `surface` card, without the 🎉.

### 5.3 Confirmation (`TaskConfirmSheet.tsx`)

- Bottom sheet instead of a centred modal: scrim `rgba(0,0,0,.66)`, sheet `surface`, radius `28px 28px 0 0`, slide-up 280 ms `cubic-bezier(.2,.9,.3,1)`, bottom padding `max(28px, env(safe-area-inset-bottom))`.
- Content, centred: grab handle, the task's emoji in a 72 px tile (replaces the crest), `<h3 id="completion-title">Completar tarefa?</h3>`, task name in mist, a gold chip with the star icon and "+N estrelas" ("+1 estrela" for one).
- Actions: "Não" secondary (flex 1) and "Fiz sim!" primary (flex 1.6) with the `check` icon in place of the ✅ emoji. Both 56 px.
- Keep `role="dialog" aria-modal="true" aria-labelledby`, the `busy` disabling, scrim tap and Back as "Não".

### 5.4 Celebration (`Celebration.tsx`)

Keep the idea (full-screen moment, word, `+N`, haptic) and the `onDone` contract. Change the choreography:

| Time | What happens |
| --- | --- |
| 0 ms | Overlay fades in (180 ms): `radial-gradient(circle at 50% 300px, rgba(255,199,44,.22) 0, rgba(12,12,13,.96) 260px)`. Haptic fires (Android already calls `confirmAction()`; keep `navigator.vibrate(50)` on the web). |
| 0–450 ms | Gold disc (112 px) pops in with overshoot `cubic-bezier(.2,1.4,.4,1)`. Two 2 px gold rings pulse outward from it (scale 1 → 2.3, opacity .7 → 0, 1.6 s loop, second ring delayed .8 s). |
| 0–900 ms | Burst: particles fly out radially from the disc centre and stay where they land. Mix: gold stars (24 px), chalk strips (8×20 px, radius 2), gold dots (10 px). Count `min(16, 8 + 2 × stars)`. |
| 300–650 ms | The check mark draws itself inside the disc (`pathLength="1"`, `stroke-dashoffset` 1 → 0). |
| 150 ms | The word pops in: rotate "Arrasou!", "Golaço!", "Que jogada!", "É Galo!" by number of finished tasks. |
| 300 ms | Task name rises in (mist, 16 px). |
| 400 ms | Gold pill with the star icon and `+N` (score, 36 px) pops in. |
| 650 ms | Status line rises in: when the task is now `done`, "Agora você tem {today.starBalance} estrelas" using the real balance from the snapshot; when it is `submitted`, "Esperando o OK de um responsável". Never add the stars optimistically. |
| 2100–2400 ms | Fade out, then `onDone()`. A tap anywhere skips straight to `onDone()`. |

Particle technique (no library, no per-particle keyframes): each particle is a zero-size wrapper at the disc centre with `transform: rotate(θ)`; its child runs one of three shared keyframes that only translate along Y, so the rotation gives the direction.

```css
@keyframes fly-a { 0% { transform: translateY(0) scale(.2); opacity: 0 } 20% { opacity: 1 } 100% { transform: translateY(-130px) scale(1); opacity: 1 } }
@keyframes fly-b { /* same, -200px */ }
@keyframes fly-c { /* same, -285px */ }
.fly-a { animation: fly-a .7s cubic-bezier(.12,.8,.2,1) both }
.fly-b { animation: fly-b .8s cubic-bezier(.12,.8,.2,1) both }
.fly-c { animation: fly-c .9s cubic-bezier(.12,.8,.2,1) both }
```

Angles (degrees from straight up; class): the mock-up's twelve, −80 a, −55 b, −30 c, −12 b, 8 c, 28 b, 52 b, 80 a, 110 a, 138 b, −138 b, −110 a, plus −42 a, 40 a, −68 b and 66 b to reach the maximum of 16, with `animation-delay` between 0 and 100 ms. `Celebration.tsx` orders the table so that any first 8 or more are balanced left and right. Keep the longest throw (`c`) within ±35° of vertical and keep 150°–210° empty so nothing lands on the text. On narrow or short viewports the burst is scaled down (to no less than 0.3) so every particle lands on screen.

Requirements: `role="status"` on the text block; `@media (prefers-reduced-motion: reduce)` shows the final state with a fade only; give particles a stable hook such as `data-particle` for tests. When the last task of the day is finished, use "Dia completo!" as the word and the maximum particle count.

### 5.5 Headline after a task and the Notícias tab (`NewsSheet.tsx`, `NewsTab.tsx`)

- Shared card anatomy: a 10 px jersey-stripe trim at the top (replaces the 160 px crest header), source pill (score caps, gold on gold-tint) and date in mist 12 px, headline 22/28 900 (keep the four-line clamp), summary 15/22 600 mist (keep the three-line clamp and the "same as title" rule), primary "Ler artigo completo" with the `external` icon (flat gold, no gradient, no glow).
- After a task: bottom sheet with `aria-label="Notícias do Galo"`, a 32 px crest disc and the gold caps kicker "Notícias do Galo", then the card content, then a text button "Fechar". Loading, empty and error states keep their current strings in the headline slot, with "Tentar novamente" as the primary on error.
- Notícias tab: the featured story as a card (no "Fechar"), then a "Mais notícias" list of the remaining `news.items` (title 15/20 800, "source · date" in ash, `chevron`). Tapping a row features it. This replaces the underlined "Próxima notícia" link.

### 5.6 Prêmios (`RewardCard.tsx`)

- Header per 5.1. No "Oi, Vitor!", no collapsible "Meus Prêmios (3)", no "Ver todos" toggle on this tab.
- Card: `surface`, radius 20, padding 14. Emoji tile 52 px with `reward.emoji` (the field is already in `contract.ts` and sent by `SparkRoutine.toJson`, but `ChildRewards` ignores it), name 16/20 800, optional description 13 px mist, cost line with the star icon and "{n} estrelas" in score 18 gold.
- States: affordable → gold "Resgatar" button (44 px). Requested → outlined pill with the `clock` icon and "Pedido!". Not affordable → `lock` icon instead of a button, plus a progress bar (`raised` track, gold fill at `balance / cost`) and "Faltam N" ("Falta 1") in mist. Out of stock (a limited prize with quantity 0) → `lock` and "Esgotado" in mist under the cost, without the bar. This replaces the grey disabled button.
- Loading, error and empty states keep their strings; the empty state uses the `gift` icon instead of 🎁.

### 5.7 Sign-in and access states (`AccessScreen.tsx`, used by `AuthScreen.tsx`)

- Ground `pitch` instead of navy `#111827`.
- Top: a 340 px full-width panel of 39 px chalk and black stripes with a slanted bottom edge (`clip-path: polygon(0 0, 100% 0, 100% 80%, 0 100%)`). Overlapping its edge, the crest on a 132 px chalk disc with a 4 px gold ring and an 8 px pitch halo. This fixes the current crest, which is black artwork on a navy ground.
- "Galo Stars" 40/44 900 in chalk followed by the `star` icon in gold (not the emoji), the existing tagline in mist 16/24, the white "Entrar com Google" button full width and 56 px high with the existing `google-g.png`, and the family note in ash 13 px with the `lock` icon (today it is `#4B5563` on navy, 2.3:1).
- The thirteen other states in `AuthScreen.tsx` keep their titles and messages in the same layout: title 28/34 900 in chalk (gold is reserved for the wordmark), `detail` in `#E0B64A`, primary action as a gold button, "Sair" as a secondary button. On short or landscape viewports shrink the stripe panel to 30% of the height so the action stays above the fold.
- `labels.appTitle` comes from `pronto/generated-spark/view.json`; `pronto/spark.cue` now sets it to "Galo Stars" without the emoji.

### 5.8 Account sheet (`AccountSheet.tsx`)

- Bottom sheet opened from the crest button: 56 px rows on `raised`. "Área dos pais" with `lock` (only when `snapshot.review` exists, disabled while `review.status === 'unlocking'`, dispatching `openTaskReview`), "Atualizar" with `refresh`, and "Sair" with `logout` (keep `id="logout"`).
- When `review.status === 'locked'` carries a `message`, show it inside the sheet as a `role="alert"` line in `danger`, and keep the sheet open.
- Remove the footer of gold and underlined text buttons ("Área dos pais", "Atualizar", "Sair") from every tab. With it, a child could sign the family out with one stray tap.
- Add the sheet to `hasOverlay` and to the Back / Escape handler in `App.tsx`.

### 5.9 Bottom navigation (`official/ui/navigation.css`)

- Keep `<nav aria-label="Navegação principal">`, the three `<a aria-current>` links, their `aria-label`s and order.
- Bar: `pitch`, 1 px `raised` top border, 76 px high plus `env(safe-area-inset-bottom)`.
- Item: icon inside a 64×32 px pill, label 12/16 800. Active: gold pill, gold-ink icon, chalk label. Inactive: no pill, mist icon and label. Drop the grey cell background and the 26 px top marker. Focus ring 3 px gold.
- Icons from section 4, replacing the filled paths in `components/child/navigation.ts` for the official UI only.

### 5.10 Parent review (`official/TaskReview.tsx`, `components/parent/PendingApprovals.tsx`)

Mock-ups: the "Conta e opções", "Área dos pais" and "Área dos pais, tudo revisado" frames on the canvas. It is the parent's screen, so it stays calmer than the child's, but it uses the same tokens. `PendingApprovals` and `ApprovalCard` are shared with the legacy parent page; fork them into `official/ui/` like the rest. The unlock step is the system credential prompt (`SparkReviewSession`), which cannot be themed and is not drawn.

- Ground `pitch`, no bottom navigation (as today).
- First row: "Voltar para o filho" as a secondary pill button with a left chevron, top left, 44 px (today a gold-outlined button squeezed beside the title). It still dispatches `closeTaskReview`.
- Title "Painel dos Pais" 24/28 900 without the family emoji, the child's name in mist below.
- Day card: `surface`, radius 20, no border. Top row: the `<label for="review-day">Dia da revisão</label>` as a caps label and "Atualizar" as a tertiary button with the `refresh` icon (today underlined text). Second row: "Hoje" and "Ontem" as 44 px pills (`aria-pressed`; selected is gold fill with gold-ink text, today the only cue is a text colour) and the native date input filling the rest (`raised`, radius 14, `color-scheme: dark`, no border).
- Status line under the card: "Registrando decisão…" in mist while busy; success ("Tarefa aprovada." / "Tarefa recusada.") in chalk with a gold check badge instead of green text; failures in `danger` with `role="alert"`.
- Section title "Aguardando Aprovação (n)" in mist 16 px 800 with the `clock` icon, replacing the ⏳.
- Approval card: `surface`, radius 20, padding 14, no gold border. Emoji tile 44 px (`today` icon when there is no emoji, replacing 📝), name 16/20 800, then one meta line: star icon with "N estrelas" in score gold (replacing ⭐) and the submission time with a small `clock` in ash.
- Actions on their own full-width row, 48 px high: "Recusar" as a `danger` outline button (flex 1) and "Aprovar" as the gold primary with the `check` icon (flex 1.6). This is a copy change from "Não" / "Sim", which answered a question the screen never asks; the `aria-label`s "Recusar {name}" and "Aprovar {name}" stay.
- Empty state: a `surface` card with a gold check badge and the existing sentence "Nenhuma tarefa aguardando aprovação neste dia."
- Loading and error keep their strings, in mist and `danger`. "Voltando para o modo filho…" is centred on `pitch`.

### 5.11 Parent tools shared by 5.10, 5.12 and 5.13 (`official/ui/parent/`)

These screens were added after the mock-ups, so they have no frame on the canvas. They follow the parent review frame.

- Entry from "Painel dos Pais": "Gerenciar tarefas" (`#manage-routine`, `today` icon) and "Gerenciar prêmios" (`#manage-rewards`, `gift` icon) are two `surface` tiles in a two-column grid between the title and the day card (one column under 340 px). Each is 56 px high, radius 16, icon in gold, label 15/20 800, `chevron` in ash. They are navigation, so they are not gold buttons: gold stays for "Aprovar".
- Manager top bar: "Voltar" (`#routine-back` / `#reward-back`) as a secondary pill with the `back` icon, top left, and "Voltar para o filho" (`#routine-lock` / `#reward-lock`) as a tertiary button with the `lock` icon, top right. The `h1` (24/28 900, focusable, receives focus when the title changes) sits on its own line below. No bottom border under the bar.
- Feedback: `StatusLine` as in 5.10. "Salvando…" in mist.
- Section titles ("Tarefas ativas (2)", "Aguardando aprovação (1)"): mist 16/24 800 with an icon where one helps (`clock` for waiting approval, `gift` for waiting delivery); no emoji.
- Form fields: label 13/18 800 in mist above the field; field `raised`, radius 14, min-height 52, padding `0 14px`, no border, chalk text 16 px, `color-scheme: dark`, 2 px gold outline on focus. Textarea the same with 12 px vertical padding. The emoji field is 72 px wide with the character centred at 24 px.
- Form actions: "Cancelar" secondary (flex 1) and the save button primary (flex 1.6), both 52 px, wrapping under 340 px. "Arquivar …" is a full-width `danger` outline button below them, separated by 16 px.
- Archive confirmation: a `surface` card with the question in chalk 16/24 and the same two-button row: "Cancelar" secondary, "Confirmar arquivamento" `danger` outline.
- Empty lists: a `surface` card, mist 15/22 600.

### 5.12 Routine editor (`official/RoutineManager.tsx`)

- "+ Nova tarefa" (`#routine-create`): full-width primary, 52 px, `plus` icon, the text without the "+".
- Task row (a `<button data-task-id>` when active): `surface`, radius 20, padding `10px 12px`, min-height 68. Emoji tile 44 px, name 16/20 800, meta line in mist 13 px with the recurrence ("Todo dia" or the weekday list) and, when set, a `clock` and the time. Right: star and value in score 18 gold, then `chevron` in ash.
- Archived rows are not buttons: 60% opacity, no chevron.
- Weekday picker: seven round 44 px toggles in one row (they shrink to 40 px under 340 px), `aria-pressed`, each showing the initial of the day (D S T Q Q S S) with the full day name as its accessible name. On: gold fill, gold-ink letter. Off: `raised`, mist letter. Keep the `routine-day-N` ids.
- Fields in order: Nome da tarefa, Emoji / Ícone and Valor em estrelas side by side, Dias da semana, Horário (opcional).

### 5.13 Reward manager (`official/RewardManager.tsx`) and reward states on Prêmios

- Section switch (`#reward-requests`, `#reward-catalog`): two 44 px pills in a `surface` capsule, `aria-pressed`; on is gold fill with gold-ink text, off is mist text. "Atualizar" is a tertiary button with the `refresh` icon on the same row.
- Pedidos → "Aguardando aprovação (n)": the approval card from 5.10 (emoji tile, name, cost with the star icon, "Recusar" / "Aprovar") with the note "O custo sai do saldo ao aprovar." in ash 13 px between the title block and the actions.
- Pedidos → "Aguardando entrega (n)": `surface` card with tile, name and cost, then a full-width secondary button, 48 px, `check` icon, "Marcar como entregue".
- Catálogo: "+ Novo prêmio" (`#reward-create`) as in 5.12. Reward row (a `<button data-reward-id aria-label="Editar {name}">`): emoji tile 52 px, name 16/20 800, optional description in mist 13 px (two-line clamp), cost in score 18 gold with the star icon, `chevron`. Archived rows as in 5.12.
- Fields in order: Nome do prêmio, Emoji / Ícone and Custo em estrelas side by side, Descrição (opcional).
- The child's Prêmios card (5.6) shows one state per request, each with an icon and words, never colour alone:

| `requestStatus` | Right side of the card | Line under the cost |
| --- | --- | --- |
| none, affordable | gold "Resgatar" | none |
| none, not affordable | `lock` | progress bar and "Faltam N" |
| none, out of stock | `lock` | "Esgotado" in mist |
| `pending` | outlined `gold-soft` pill, `clock`, "Pedido!" | "Aguardando aprovação" in mist |
| `approved` | gold-tint pill with gold border, `check`, "Aprovado" | "Aguardando entrega" in mist |
| `delivered` | gold disc with the `gift` icon in gold-ink | "Prêmio entregue" in chalk |
| `declined` | `close` icon in ash | "Pedido recusado" in mist |

## 6. Android host (`android/spark`)

- `res/values/styles.xml`: `spark_access_background` `#111827` → `#0C0C0D`. This also fixes the window background, the root frame behind the transparent system bars, the pre-paint WebView colour and the host error view.
- `res/values-v31/styles.xml`: the splash background follows the same colour.
- `SparkWebView.kt`: the separate routine bar colour is gone; the host uses `spark_access_background` for every state, so `show()` no longer switches colours between access and routine states.
- `frontend/official/index.html`: `theme-color` `#1A1A1A` → `#0C0C0D`.
- Launcher: `spark_launcher` was a plain PNG copied from `frontend/public/icon-192.png`. It is now an adaptive icon (`drawable/spark_launcher.xml`) like the legacy module's `galo_icon.xml`: background `spark_launcher_gold` `#FFC72C`, the crest vector (`spark_crest.xml`) as foreground through an 18% inset (`spark_launcher_crest.xml`), and the same inset vector as the `monochrome` layer for themed icons. `windowSplashScreenAnimatedIcon` points at it.
- No change to the bridge, the CSP, the asset loader or the account chooser (system UI).

## 7. Accessibility and motion

- Contrast: every text pair in section 2 is at least 4.5:1; do not put gold text on chalk (1.6:1), use pitch there.
- Real elements: rows and coins are `<button>`, nav items are `<a>`, sheets are `role="dialog"` with focus moved in and restored, background `inert` while open (already done for the current overlays).
- 200% text and 320 px width: rows grow in height (use `min-height`, never fixed heights on text containers), the hero stripes hide under 340 px, button rows wrap.
- Reduced motion: sheets and celebration fade only.
- State is never colour-only: each task and reward state has an icon and a word.

## 8. Tests and docs

Done in `1.0.0-spark.6`. With the fork from section 1, only the official suites changed. One trap remains: `SparkPage.kt` matches `innerText`, which CSS `text-transform: uppercase` changes, so compare case-insensitively (or keep caps labels out of what the Android test reads).

| File | What it checks now |
| --- | --- |
| `spark-web/test/access.spec.js` | Nav background `rgb(12, 12, 13)`; `[data-particle]` count `min(16, 8 + 2 × stars)` (16 on a complete day); the celebration found by role `status` and any of the five words; "Pedido!"; the "Mais notícias" rows; "Atualizar" and `#logout` through "Conta e opções". |
| `frontend/src/__tests__/screens/OfficialReview.test.tsx` and the other official screen and component tests | Open "Conta e opções" before "Área dos pais"; "Aprovar" / "Recusar". |
| `android/spark/src/androidTest/.../SparkFirebaseEmulatorTest.kt` | "Sair" and "Área dos pais" through the account sheet; any of the five celebration words. Screenshots and the test list are in `android/spark/src/androidTest/README.md`. |
| `frontend/e2e-original/*` | Unchanged. |
| `CLAUDE.md`, `docs/android/official-design.md`, `README.md`, `docs/android/spark-preview.md`, `android/README.md`, `spark-web/README.md` | Describe the matchday design with the `screenshots/spark/*-spark6.png` captures. |

## 9. Order of work

All eight steps shipped in `1.0.0-spark.6`. The commands below remain the check after any change to the official UI.

1. Foundations: tokens, `theme.css`, fonts, `Icon.tsx`, Android colours and `theme-color`. Nothing visible moves yet except the ground colour.
2. Shell: header, account sheet (with the parents' entry), bottom navigation.
3. Hoje: hero, task rows with visible states, confirmation sheet.
4. Celebration.
5. News sheet and Notícias tab.
6. Prêmios.
7. Sign-in and the access states, then the parent review screen.
8. Launcher icon and splash, test updates, screenshots, docs.

Each step is shippable on its own. After each one run:

```sh
npm --prefix frontend run lint && npm --prefix frontend test -- --run
npm --prefix frontend run build:official
npm --prefix spark-web run test:browser        # the official app in a browser
cd android && ./gradlew assembleDebug testDebugUnitTest lintDebug
```

The CI job `e2e-tests` (`playwright.original.config.ts` against the reference checkout) must stay green without any change; if it fails, a shared component was edited by mistake.

Then walk the checklist in `docs/android/official-design.md` on a device: signed out, account chooser, denied, unpublished, empty day, offline, sign-out; Hoje → confirm → celebration → headline; each tab; landscape, 320 px, 200% text, Android Back, reduced motion.

## 10. Open points

- The crest is the club's registered mark. That is fine for a private family app; a Play Store listing would need the club's permission or an original mark.
- Tasks carry a `description` in the contract that the UI never shows. It could become a second line in the confirmation sheet.
