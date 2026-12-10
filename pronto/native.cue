package galo

// DivKit applies these styles to IDs emitted from the two HTML screens.
let P = code.surface.design.colors

#Paper:   {type: "solid", color: P.primary}
#Ink:     {type: "solid", color: P.neutral}
#Gold:    {type: "solid", color: P.accent}
#Gutter:  {left: 24, right: 24, ...}
#Type:    {font_size_unit: "sp", ...}
#Display: #Type & {font_family: "sans-serif-condensed", font_weight: "bold", ...}
#Button: {
	height:        {type: "wrap_content", min_size: {value: 56}}
	accessibility: {type: "button", ...}
	...
}

cardStyles: {
	celebration: {
		"celebration-card": {background: [#Ink], item_spacing: 0, paddings: {bottom: 24}}
		"victory-illustration": {
			width:         {type: "match_parent"}
			height:        {type: "fixed", value: 206}
			scale:         "fill"
			accessibility: {mode: "exclude"}
		}
		"celebration-title": #Display & {
			font_size:      64
			text_color:     P.primary
			letter_spacing: -1.5
			margins:        #Gutter & {bottom: 20}
		}
		"task-receipt": {
			item_spacing: 0
			background:   [#Paper]
			paddings:     #Gutter & {top: 18, bottom: 22}
		}
		submission:        {item_spacing: 8, content_alignment_vertical: "center"}
		"submitted-label": #Type & {font_size: 16, font_weight: "medium", text_color: "#535249"}
		"task-name":       #Display & {font_size: 29, text_color: P.neutral, margins: {top: 9}}
		"task-stars": #Display & {
			font_size:  33
			text_color: P.neutral
			background: [#Gold]
			width:      {type: "wrap_content"}
			paddings:   {left: 12, right: 12, top: 2, bottom: 2}
			margins:    {top: 13}
		}
		"pending-note": #Type & {font_size: 16, text_color: "#535249", margins: {top: 10}}
		"advance-story": #Button & #Type & {
			font_size:                 17
			font_weight:               "bold"
			text_color:                P.primary
			text_alignment_horizontal: "center"
			text_alignment_vertical:   "center"
			border:                    {corner_radius: 4, stroke: {color: P.border, width: 1}}
			paddings:                  {left: 14, right: 14, top: 10, bottom: 10}
			margins:                   #Gutter & {top: 20}
		}
	}
	news: {
		"news-card": {background: [#Paper], item_spacing: 0}
		"dismiss-story": #Button & {
			accessibility:              {mode: "merge", description: "Voltar para hoje"}
			orientation:                "horizontal"
			layout_mode:                "no_wrap"
			content_alignment_vertical: "center"
			item_spacing:               10
			paddings:                   #Gutter & {top: 8, bottom: 8}
			background:                 [#Ink]
		}
		"return-arrow": #Type & {
			font_size:     22
			text_color:    P.accent
			width:         {type: "wrap_content"}
			accessibility: {mode: "exclude"}
		}
		"return-label": #Type & {font_size: 16, font_weight: "medium", text_color: P.primary}
		"news-masthead": {
			paddings:                   #Gutter & {top: 24, bottom: 18}
			content_alignment_vertical: "center"
			layout_mode:                "no_wrap"
			item_spacing:               8
		}
		"news-title": #Display & {
			font_size:      32
			letter_spacing: -0.6
			text_color:     P.neutral
			width:          {type: "match_parent"}
		}
		story: {
			item_spacing: 0
			margins:      #Gutter
			paddings:     {top: 4}
			background:   [#Ink]
		}
		"story-body": {
			item_spacing: 0
			background:   [#Paper]
			paddings:     {top: 22, bottom: 26}
		}
		headline: #Type & {
			font_family:    "serif"
			font_size:      34
			font_weight:    "bold"
			text_color:     P.neutral
			letter_spacing: -0.65
		}
		byline:  #Type & {font_size: 15, font_weight: "bold", text_color: "#73541B", margins: {top: 16}}
		summary: #Type & {font_size: 18, text_color: "#3F403B", margins: {top: 18}}
	}
}
