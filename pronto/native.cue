package galo

// DivKit applies these styles to IDs from the source HTML screens.
let P = code.surface.design.colors

#Night:   {type: "solid", color: "#0B1119"}
#Gold:    {type: "solid", color: P.accent}
#Panel:   {type: "solid", color: "#172432"}
#Type:    {font_size_unit: "sp", ...}
#Display: #Type & {font_family: "sans-serif-condensed", font_weight: "bold", ...}
#Inset:   {left: 22, right: 22, ...}
#Crest:   {border: {corner_radius: 0}, tint_color: P.primary}
#Button: {
	height:                     {type: "wrap_content", min_size: {value: 50}}
	accessibility:              {type: "button", mode: "merge", ...}
	orientation:                "horizontal"
	layout_mode:                "no_wrap"
	content_alignment_vertical: "center"
	...
}
#Arrow: #Type & {
	font_size:     22
	text_color:    P.accent
	width:         {type: "wrap_content"}
	accessibility: {mode: "exclude"}
}

cardStyles: {
	celebration: {
		"celebration-card": {
			background:   [#Night]
			item_spacing: 0
			paddings:     #Inset & {top: 0, bottom: 12}
		}
		"victory-titlebar": {
			item_spacing: 12, layout_mode: "no_wrap", content_alignment_vertical: "center"
		}
		"celebration-title": #Display & {
			font_size:      62
			text_color:     P.accent
			letter_spacing: -1.8
			width:          {type: "match_parent"}
			accessibility:  {type: "header"}
		}
		"celebration-crest": #Crest
		"task-receipt": {
			item_spacing: 0, background: [#Gold], paddings: {left: 3}, margins: {top: 7}
		}
		"task-details": {
			item_spacing: 0, background: [#Panel], paddings: {left: 16, right: 16, top: 12, bottom: 12}
		}
		"task-name": #Display & {font_size: 26, text_color: P.primary}
		"task-award": {
			item_spacing:               10
			line_spacing:               2
			layout_mode:                "wrap"
			content_alignment_vertical: "center"
			margins:                    {top: 6}
		}
		"task-stars": #Display & {
			font_size: 24, text_color: P.accent, width: {type: "wrap_content"}
		}
		"pending-note": #Type & {
			font_size:   15
			font_weight: "medium"
			text_color:  "#D3DDE4"
			width:       {type: "wrap_content"}
		}
		"win-progress": #Type & {font_size: 15, text_color: "#BECBD5", margins: {top: 3}}
		"advance-story": #Button & {
			accessibility: {description: "Ver notícia do Galo"}
			margins:       {top: 13}
			paddings:      {left: 15, right: 15, top: 6, bottom: 6}
			border:        {corner_radius: 7, stroke: {color: "#48596A", width: 1}}
		}
		"advance-label": #Type & {
			font_size: 16, font_weight: "bold", text_color: P.primary, width: {type: "match_parent"}
		}
		"advance-arrow": #Arrow
	}
	news: {
		"news-card": {background: [#Night], item_spacing: 0}
		"dismiss-story": #Button & {
			accessibility: {description: "Voltar para hoje"}
			item_spacing:  9
			paddings:      #Inset & {top: 6, bottom: 6}
		}
		"return-arrow": #Arrow
		"return-label": #Type & {font_size: 16, font_weight: "medium", text_color: P.primary}
		"news-masthead": {
			background: [{type:                         "image"
				image_url:                    "luzes-da-arena.svg"
				scale:                        "fill"
				content_alignment_horizontal: "right"
				preload_required:             true}]
			layout_mode:                "no_wrap"
			content_alignment_vertical: "bottom"
			item_spacing:               9
			height:                     {type: "wrap_content", min_size: {value: 108}}
			paddings:                   #Inset & {top: 16, bottom: 16}
		}
		"news-crest": #Crest
		"news-title": #Display & {
			font_size:      25
			text_color:     P.primary
			letter_spacing: -0.5
			width:          {type: "match_parent"}
			accessibility:  {type: "header"}
		}
		story: {item_spacing: 0, paddings: #Inset & {top: 19, bottom: 17}}
		headline: #Display & {
			font_size:      37
			text_color:     P.primary
			letter_spacing: -0.7
			accessibility:  {type: "header"}
		}
		byline:  #Type & {font_size: 15, font_weight: "bold", text_color: P.accent, margins: {top: 12}}
		summary: #Type & {font_size: 18, text_color: "#D3DDE4", margins: {top: 14}}
	}
}
