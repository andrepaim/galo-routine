package galo

// Compose the staging view from the same Hoje screen, colors, and display font as the app.
sparkAndroid: {
	title:  code.meta.title
	colors: android.colors
	typography: {
		family:   #Display.font_family
		weight:   900
		masthead: 42
		balance:  38
		section:  25
	}
	today: {
		title: code.surface.screens.today.title
		blocks: [
			{kind: "masthead", label: "Olá, %1$s!"},
			{kind: "balance", label: "Saldo de estrelas"},
			{kind: "tasks", label: "Tarefas de hoje"},
		]
	}
}
