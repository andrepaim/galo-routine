package galo

// DivKit theme details for the two card surfaces mounted by the Android host.
// Keys are markup element IDs, checked against the actual Omnishell projection.
let P = code.surface.design.colors

#Paper: {type: "solid", color: P.primary}
#Panel: {type: "solid", color: P.surface}
#Frame: {left: 0, right: 0, top: 16, bottom: 8}
#Inset: {left: 20, right: 20, top: 24, bottom: 24}
#Crest: {background: [#Paper], border: {corner_radius: 12}}
#Touch: {height: {type: "wrap_content", min_size: {value: 56}}, text_alignment_vertical: "center", ...}

cardStyles: {
	news: {
		"news-card":     {paddings: #Frame, item_spacing: 20}
		"news-masthead": {item_spacing: 12}
		"news-crest":    #Crest
		"news-title":    {font_size: 20, text_color: P.accent, font_weight: "bold"}
		story: {
			background:   [#Panel]
			border:       {corner_radius: 18, stroke: {color: P.border, width: 1}}
			paddings:     #Inset
			item_spacing: 14
		}
		headline:        {font_size: 29, font_weight: "bold", text_color: P.primary}
		byline:          {font_size: 15, font_weight: "medium", text_color: P.accent}
		summary:         {font_size: 17, text_color: P.secondary}
		"dismiss-story": #Touch & {text_color: P.neutral, font_size: 17}
	}
	celebration: {
		"celebration-card":  {paddings: #Frame, item_spacing: 16, content_alignment_horizontal: "center"}
		"celebration-crest": #Crest
		"celebration-title": {font_size: 32, font_weight: "bold", text_alignment_horizontal: "center"}
		"task-name":         {font_size: 22, text_alignment_horizontal: "center"}
		"task-stars":        {font_size: 32, font_weight: "bold", text_color: P.accent, text_alignment_horizontal: "center"}
		"pending-note":      {font_size: 16, text_color: P.secondary, text_alignment_horizontal: "center"}
		"advance-story":     #Touch & {font_size: 16}
	}
}
