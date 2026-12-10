@extern(embed)

package galo

import (
	pronto "github.com/bonisoft3/pronto"
	omni "github.com/bonisoft3/omnishell:terminal"
)

_design: _ @embed(file="DESIGN.md", type=text)
_markup: _ @embed(glob="shell/screens/*.html", type=text)

_pages: {
	today:       {title: "Hoje", route: "/", states: ["empty", "available", "pending"]}
	celebration: {title: "Golaço!", route: "/comemoracao", states: ["submitted"]}
	news:        {title: "Notícias do Galo", route: "/noticias", states: ["cached", "empty"]}
	pin:         {title: "Área da família", route: "/familia", states: ["locked", "invalid"]}
	review:      {title: "Revisar tarefas", route: "/revisao", states: ["empty", "pending"]}
	manage:      {title: "Gerenciar rotina", route: "/gerenciar", states: ["tasks", "rewards"]}
	rewards:     {title: "Meus prêmios", route: "/premios", states: ["empty", "available"]}
	periods:     {title: "Períodos", route: "/periodos", states: ["active", "closed"]}
	pair:        {title: "Conectar à família", route: "/conectar", states: ["unpaired", "error"]}
}

_paths: {
	today: complete:          {states: ["available", "pending"], accepts: ["accept-today"]}
	today: completeWithProof: {states: ["available", "pending"], accepts: ["accept-proof-submit"]}
	celebration: announce:    {states: ["submitted", "submitted"], accepts: ["accept-celebration"]}
	news: read:               {states: ["cached", "cached"], accepts: ["accept-news"]}
	news: reread:             {states: ["cached", "cached"], accepts: ["accept-news-reread"]}
	pin: refuse:              {states: ["locked", "invalid"], accepts: ["accept-pin"]}
	review: approveLast:      {states: ["pending", "empty"], accepts: ["accept-review"]}
	review: inspectProof:     {states: ["pending", "pending"], accepts: ["accept-proof-review"]}
	review: editFamily:       {states: ["empty", "empty"], accepts: ["accept-family-settings"]}
	manage: chooseRewards:    {states: ["tasks", "rewards"], accepts: ["accept-manage"]}
	manage: buildCatalogue:   {states: ["rewards", "rewards"], accepts: ["accept-catalogue"]}
	rewards: request:         {states: ["available", "available"], accepts: ["accept-rewards"]}
	rewards: readLedger:      {states: ["available", "available"], accepts: ["accept-ledger"]}
	periods: close:           {states: ["active", "closed"], accepts: ["accept-periods"]}
	periods: checkTarget:     {states: ["active", "active"], accepts: ["accept-goal"]}
	periods: readOutcome:     {states: ["closed", "closed"], accepts: ["accept-goal"]}
	pair: invalidCode:        {states: ["unpaired", "error"], accepts: ["accept-pair"]}
}

_emptyNews: {
	title:  "Ainda não há notícias salvas"
	body:   "As manchetes do Galo aparecerão aqui depois da primeira atualização."
	source: ""
	date:   ""
	url:    ""
}

#Page:  or([for k, _ in _pages {k}])
_delay: 2800

// The PIN verifier and durable completion writer emit unlock and complete only
// after success. Android owns their I/O. The machine owns the destination.
machine: omni.#Machine & {
	field:   "screen"
	initial: "today"
	on: go_to_today: "today"
	states: {
		today: on: {complete: "celebration", parent: "pin", rewards: "rewards", news: "news", pair: "pair"}
		celebration: {
			on: {advance: "news", back: "news"}
			after: "\(_delay)": "news"
		}
		news: on:    {dismiss: "today", back: "today", replay: "celebration"}
		pin: on:     {unlock: "review", back: "today"}
		review: on:  {manage: "manage", periods: "periods", pair: "pair", lock: "today", back: "today"}
		manage: on:  {review: "review", periods: "periods", lock: "today", back: "review"}
		periods: on: {manage: "manage", review: "review", lock: "today", back: "review"}
		rewards: on: {back: "today", parent: "pin"}
		pair: on:    {paired: "today", back: "today"}
	}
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
		name:        "galo-routine"
		title:       "Rotina do Atleticano"
		description: "Tarefas, estrelas e notícias do Galo para a família."
		targets:     ["pages"]
		i18n:        {default: "pt-BR", locales: "pt-BR": path: "pt-br", catalogues: "messages/pt-BR.json": {}}
		ir:          {source: "ir.html", sha256: "8118ca9af73e03fee58cbf66eed481b9d6499289e9058c10a01f504e65ee97c3"}
	}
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

// The phone reads these values from the packaged asset. All route names and
// event destinations must be declared Pronto screens.
android: {
	initial:            machine.initial & #Page
	celebrationDelayMs: _delay
	screens:            {for k, s in code.surface.screens {(k): {title: s.title, route: s.route}}}
	transitions: {for k, _ in _pages {
		(k): {
			for event, target in machine.on {(event): target & #Page}
			for event, target in machine.states[k].on {(event): target & #Page}
		}
	}}
	colors: {
		let P = code.surface.design.colors
		background: P.neutral
		surface:    P.surface
		gold:       P.accent
		text:       P.primary
		muted:      P.secondary
		border:     P.border
	}
	newsFallback: _emptyNews
}

// CSS emitted by Pronto supplies the palettes consumed by project-native.ts.
designCss: (pronto.#emit & {"code": code, "terminal": terminal}).designCss
