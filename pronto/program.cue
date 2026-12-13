@extern(embed)

package galo

import (
	pronto "github.com/bonisoft3/pronto"
)

_design: _ @embed(file="DESIGN.md", type=text)
_markup: _ @embed(glob="shell/screens/*.html", type=text)

// The official Firebase clients: the Android WebView and the website mount the
// same React screens (frontend/src/official), so each screen here is one of
// theirs. Navigation lives in that application; this program describes it.
_pages: {
	access:      {title: "Entrar", route: "/entrar", states: ["signedOut", "invited"]}
	today:       {title: "Hoje", route: "/", states: ["empty", "available", "pending"]}
	celebration: {title: "Comemoração", route: "/comemoracao", states: ["submitted"]}
	news:        {title: "Notícias", route: "/noticias", states: ["featured", "saved"]}
	rewards:     {title: "Prêmios", route: "/premios", states: ["available", "requested"]}
	progress:    {title: "Meu progresso", route: "/progresso", states: ["goals", "ledger"]}
	parent:      {title: "Área dos pais", route: "/pais", states: ["locked", "review"]}
	manage:      {title: "Gerenciar", route: "/gerenciar", states: ["tasks", "rewards"]}
}

_paths: {
	access: acceptInvite:   {states: ["invited", "invited"], accepts: ["accept-access"]}
	today: submit:          {states: ["available", "pending"], accepts: ["accept-today", "accept-submit"]}
	today: withdraw:        {states: ["pending", "available"], accepts: ["accept-withdraw"]}
	celebration: announce:  {states: ["submitted", "submitted"], accepts: ["accept-celebration"]}
	news: read:             {states: ["featured", "featured"], accepts: ["accept-news"]}
	rewards: request:       {states: ["available", "requested"], accepts: ["accept-rewards"]}
	progress: readLedger:   {states: ["goals", "ledger"], accepts: ["accept-progress"]}
	parent: unlock:         {states: ["locked", "review"], accepts: ["accept-unlock"]}
	parent: approve:        {states: ["review", "review"], accepts: ["accept-review"]}
	manage: editTasks:      {states: ["tasks", "tasks"], accepts: ["accept-manage-tasks"]}
	manage: editRewards:    {states: ["rewards", "rewards"], accepts: ["accept-manage-rewards"]}
}

code: pronto.#App & {
	state: entities: {
		Navigation: {
			table:      "navigation"
			durability: "tab"
			fields: [
				{name: "id", ordinal: 1, type: "string", pk: true},
				{name: "screen", ordinal: 2, type: "string"},
			]
			seed: [{id: "current", screen: "today"}]
		}
	}
	capabilities: {blobs: false, hatches: {}, vendored: {}, native: ["android"]}
	surface: {
		screens: {
			for k, v in _pages {
				(k): v & {
					markup: _markup["shell/screens/\(k).html"]
					strip:  false
					forms:  []
					paths:  _paths[k]
				}
			}
		}
		handlers: {}
		flows:    {}
		design:   (pronto.#DesignMd & {text: _design}).design
	}
	meta: {
		name:        "galo-stars"
		title:       "Galo Stars"
		description: "Tarefas, estrelas, prêmios e notícias do Galo para a família."
		targets:     ["pages"]
		i18n:        {default: "pt-BR", locales: "pt-BR": path: "pt-br", catalogues: "messages/pt-BR.json": {}}
		ir:          {source: "ir.html", sha256: "8745f8d188ee995e15fd4661724a623775f171c31ed820990813eeaf11546abc"}
	}
}

// Each palette role is one of the named official tokens, so the two can never drift.
code: surface: design: colors: {
	let C = code.surface.design.colors
	primary:         C.chalk
	secondary:       C.mist
	accent:          C.gold
	neutral:         C.pitch
	border:          C.raised
	"surface-muted": C.raised
}

terminal: (pronto.#DefaultTerminal & {"code": code}).out
shell: (pronto.#shellConfig & {
	"code":    code
	floors:    terminal.capabilities.floors
	hatch:     terminal.capabilities.hatch
	presenter: terminal.capabilities.presenter
	native:    code.capabilities.native
	server:    false
}).out

// frontend/tailwind.config.js reads these colours, in the shape it has always used.
officialColors: {
	let C = code.surface.design.colors
	pitch:   C.pitch
	surface: C.surface
	raised:  C.raised
	chalk: {DEFAULT: C.chalk, ink: C["chalk-ink"], track: C["chalk-track"]}
	mist: C.mist
	ash:  C.ash
	gold: {
		DEFAULT:       C.gold
		edge:          C["gold-edge"]
		ink:           C["gold-ink"]
		soft:          C["gold-soft"]
		"soft-border": C["gold-soft-border"]
	}
	secondary: {DEFAULT: C["button-secondary"], edge: C["button-secondary-edge"]}
	danger: C.danger
}

// The IR's screens, routes and states, so the generator can compare them with the reviewed IR.
screens: {for k, s in code.surface.screens {(k): {route: s.route, states: s.states, paths: s.paths}}}
