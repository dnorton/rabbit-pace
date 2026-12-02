package main

import (
	"fmt"
	"io"
	"strings"

	"charm.land/lipgloss/v2"
	"charm.land/lipgloss/v2/table"
)

// Report is what a command prints: a few summary lines and an optional
// table. It can be rendered for the terminal or as Markdown.
type Report struct {
	Summary []Field `json:"summary"`
	Table   *Table  `json:"table,omitempty"`
}

// Field is one "Label: value" summary line. Calculated marks the value
// rabbit worked out (rather than one the user gave), which is highlighted.
type Field struct {
	Label      string `json:"label"`
	Value      string `json:"value"`
	Calculated bool   `json:"calculated,omitempty"`
}

// Table is a table of right-aligned values.
type Table struct {
	Headers []string `json:"headers"`
	Rows    []Row    `json:"rows"`
	// TrendCols are the columns coloured by each row's Trend (the pace
	// and speed columns).
	TrendCols []int `json:"trendCols,omitempty"`
	// LeftCols are text columns, aligned left rather than right.
	LeftCols []int `json:"leftCols,omitempty"`
}

// isLeft reports whether column col is left-aligned.
func (t *Table) isLeft(col int) bool {
	for _, c := range t.LeftCols {
		if c == col {
			return true
		}
	}
	return false
}

// Row is one table row.
type Row struct {
	Cells     []string `json:"cells"`
	Highlight bool     `json:"highlight,omitempty"` // a row to pick out, such as halfway or the race you ran
	Trend     int      `json:"trend,omitempty"`     // -1 faster than target, +1 slower, 0 on target
}

// Colours use the terminal's 16 basic ANSI colours, so they follow the
// user's own theme and stay readable on light and dark backgrounds.
var (
	labelStyle  = lipgloss.NewStyle().Faint(true)
	valueStyle  = lipgloss.NewStyle().Bold(true)
	calcStyle   = valueStyle.Foreground(lipgloss.Color("6")) // cyan, like the table header
	headerStyle = lipgloss.NewStyle().Bold(true).Foreground(lipgloss.Color("6")).Padding(0, 1).Align(lipgloss.Right)
	cellStyle   = lipgloss.NewStyle().Padding(0, 1).Align(lipgloss.Right)
	borderStyle = lipgloss.NewStyle().Faint(true)
	fasterColor = lipgloss.Color("2") // green
	slowerColor = lipgloss.Color("3") // yellow
	halfColor   = lipgloss.Color("5") // magenta
)

// WriteStyled renders r for a terminal. Colours are written as ANSI codes;
// main wraps stdout so they're dropped when it isn't a terminal or
// NO_COLOR is set.
func (r Report) WriteStyled(w io.Writer) error {
	width := 0
	for _, f := range r.Summary {
		width = max(width, len(f.Label))
	}
	var b strings.Builder
	for _, f := range r.Summary {
		label := fmt.Sprintf("%-*s", width, f.Label)
		style := valueStyle
		if f.Calculated {
			style = calcStyle
		}
		fmt.Fprintf(&b, "%s  %s\n", labelStyle.Render(label), style.Render(f.Value))
	}

	if t := r.Table; t != nil {
		trendCol := make(map[int]bool)
		for _, c := range t.TrendCols {
			trendCol[c] = true
		}
		rows := make([][]string, len(t.Rows))
		for i, row := range t.Rows {
			rows[i] = row.Cells
		}
		tbl := table.New().
			Border(lipgloss.RoundedBorder()).
			BorderStyle(borderStyle).
			Headers(t.Headers...).
			Rows(rows...).
			StyleFunc(func(i, col int) lipgloss.Style {
				if i == table.HeaderRow {
					if t.isLeft(col) {
						return headerStyle.Align(lipgloss.Left)
					}
					return headerStyle
				}
				row, style := t.Rows[i], cellStyle
				if t.isLeft(col) {
					style = style.Align(lipgloss.Left)
				}
				if trendCol[col] {
					switch {
					case row.Trend < 0:
						style = style.Foreground(fasterColor)
					case row.Trend > 0:
						style = style.Foreground(slowerColor)
					}
				}
				if row.Highlight {
					style = style.Bold(true)
					if col == 0 {
						style = style.Foreground(halfColor)
					}
				}
				return style
			})
		fmt.Fprintf(&b, "\n%s\n", tbl.Render())
	}

	_, err := io.WriteString(w, b.String())
	return err
}

// WriteMarkdown renders r as Markdown: the summary as a bulleted list and
// the table as a pipe table, ready to paste into Obsidian or a README.
func (r Report) WriteMarkdown(w io.Writer) error {
	var b strings.Builder
	for _, f := range r.Summary {
		value := f.Value
		if f.Calculated {
			value = "**" + value + "**"
		}
		fmt.Fprintf(&b, "- **%s:** %s\n", f.Label, value)
	}

	if t := r.Table; t != nil {
		b.WriteString("\n| " + strings.Join(t.Headers, " | ") + " |\n|")
		for col := range t.Headers {
			if t.isLeft(col) {
				b.WriteString(":---|")
			} else {
				b.WriteString("---:|")
			}
		}
		b.WriteString("\n")
		for _, row := range t.Rows {
			cells := append([]string(nil), row.Cells...)
			if row.Highlight {
				cells[0] = "**" + cells[0] + "**"
			}
			b.WriteString("| " + strings.Join(cells, " | ") + " |\n")
		}
	}

	_, err := io.WriteString(w, b.String())
	return err
}

// write renders r as Markdown if markdown is set, otherwise for the
// terminal.
func (r Report) write(w io.Writer, markdown bool) error {
	if markdown {
		return r.WriteMarkdown(w)
	}
	return r.WriteStyled(w)
}
