package galo

// DivKit applies these styles to IDs from the source HTML screens.
let P = code.surface.design.colors

#Paper:   {type: "solid", color: P.primary}
#Ink:     {type: "solid", color: P.neutral}
#Gold:    {type: "solid", color: P.accent}
#Type:    {font_size_unit: "sp", ...}
#Display: #Type & {font_family: "sans-serif-condensed", font_weight: "bold", ...}
#Button: {
	height:        {type: "wrap_content", min_size: {value: 52}}
	accessibility: {type: "button", ...}
	...
}
#Trim: {
	width:         {type: "match_parent"}
	scale:         "stretch"
	border:        {corner_radius: 0}
	accessibility: {mode: "exclude"}
	...
}

cardStyles: {
	celebration: {
		"celebration-card": {
			background:                   [#Ink]
			item_spacing:                 0
			content_alignment_horizontal: "center"
			paddings:                     {top: 16, bottom: 20}
		}
		"victory-pennant": {
			width:        {type: "match_parent", max_size: {value: 400}}
			margins:      {left: 24, right: 24}
			item_spacing: 0
		}
		"victory-illustration": #Trim & {height: {type: "fixed", value: 52}}
		"pennant-body": {
			background:                   [{type: "image", image_url: "flamula-tecido.svg", scale: "stretch", preload_required: true}]
			item_spacing:                 0
			content_alignment_horizontal: "center"
			paddings:                     {left: 30, right: 30, top: 8, bottom: 11}
		}
		"celebration-crest": {border: {corner_radius: 0}}
		"celebration-title": #Display & {
			font_size:                 54
			text_color:                P.neutral
			letter_spacing:            -1.5
			accessibility:             {type: "header"}
			text_alignment_horizontal: "center"
		}
		"task-stars": #Display & {
			font_size:                 38
			text_color:                P.primary
			background:                [#Ink]
			text_alignment_horizontal: "center"
			width:                     {type: "wrap_content"}
			paddings:                  {left: 13, right: 13, top: 1, bottom: 1}
			margins:                   {top: 5}
		}
		"pennant-tail": #Trim & {height: {type: "fixed", value: 62}}
		"task-receipt": {
			item_spacing:                 0
			content_alignment_horizontal: "center"
			paddings:                     {left: 22, right: 22, top: 18, bottom: 20}
		}
		"submitted-label": #Type & {
			font_size:                 14
			font_weight:               "medium"
			text_color:                P.accent
			text_alignment_horizontal: "center"
		}
		"task-name": #Display & {
			font_size:                 29
			text_color:                P.primary
			text_alignment_horizontal: "center"
			margins:                   {top: 3}
		}
		"pending-note": #Type & {
			font_size:                 16
			text_color:                P.secondary
			text_alignment_horizontal: "center"
			margins:                   {top: 6}
		}
		"advance-story": #Button & #Type & {
			width:                     {type: "wrap_content"}
			font_size:                 16
			font_weight:               "bold"
			text_color:                P.neutral
			background:                [#Paper]
			border:                    {corner_radius: 28}
			text_alignment_horizontal: "center"
			text_alignment_vertical:   "center"
			paddings:                  {left: 24, right: 24, top: 9, bottom: 9}
			margins:                   {left: 20, right: 20}
		}
	}
	news: {
		"news-card": {background: [#Ink], item_spacing: 0}
		"dismiss-story": #Button & {
			accessibility:              {mode: "merge", description: "Voltar para hoje"}
			orientation:                "horizontal"
			layout_mode:                "no_wrap"
			content_alignment_vertical: "center"
			item_spacing:               9
			paddings:                   {left: 18, right: 18, top: 6, bottom: 6}
		}
		"return-arrow": #Type & {
			font_size:     22
			text_color:    P.accent
			width:         {type: "wrap_content"}
			accessibility: {mode: "exclude"}
		}
		"return-label": #Type & {font_size: 16, font_weight: "medium", text_color: P.primary}
		story:          {background: [#Paper], item_spacing: 0, margins: {left: 14, right: 14}}
		"news-masthead": {
			background:                 [#Gold]
			item_spacing:               8
			layout_mode:                "no_wrap"
			content_alignment_vertical: "center"
			paddings:                   {left: 20, right: 6, top: 12, bottom: 12}
		}
		"publication-name": {width: {type: "match_parent"}, item_spacing: 3}
		"news-crest":       {border: {corner_radius: 0}}
		"news-title": #Display & {
			font_size:      33
			letter_spacing: -0.8
			text_color:     P.neutral
			accessibility:  {type: "header"}
		}
		"printed-football": {border: {corner_radius: 0}, accessibility: {mode: "exclude"}}
		"story-body": {
			item_spacing: 0
			paddings:     {left: 20, right: 20, top: 20, bottom: 12}
		}
		byline: #Type & {
			font_size:   15
			font_weight: "bold"
			text_color:  "#645027"
			margins:     {bottom: 12}
		}
		headline: #Type & {
			font_family:    "serif"
			font_size:      33
			font_weight:    "bold"
			accessibility:  {type: "header"}
			text_color:     P.neutral
			letter_spacing: -0.65
		}
		summary: #Type & {font_size: 18, text_color: "#3F403B", margins: {top: 15}}
	}
}
