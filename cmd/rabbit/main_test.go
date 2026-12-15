package main

import (
	"encoding/json"
	"errors"
	"flag"
	"io"
	"reflect"
	"strings"
	"testing"
)

func TestRunRejectsExtraArgs(t *testing.T) {
	tests := [][]string{
		{"-pace", "4:30", "-dist", "10k", "-every", "2", "miles"},
		{"-pace", "4:30", "-dist", "10k", "oops", "-mph"},
		{"-time", "45:30", "-dist", "13.1", "miles", "-only"},
	}
	for _, args := range tests {
		err := run(args, io.Discard)
		if err == nil || !strings.Contains(err.Error(), "unexpected argument") {
			t.Errorf("run(%q) error = %v, want unexpected argument", args, err)
		}
	}
}

func TestRunAcceptsValidArgs(t *testing.T) {
	tests := [][]string{
		{"-pace", "4:30", "-dist", "10k", "-every", "2 miles"},
		{"-pace", "4:30", "-dist", "10k", "-every", "2mi", "-mph"},
		{"-time", "45:30", "-dist", "10k", "-only"},
	}
	for _, args := range tests {
		if err := run(args, io.Discard); err != nil {
			t.Errorf("run(%q) error: %v", args, err)
		}
	}
}

func TestRunRemovedSubcommands(t *testing.T) {
	tests := []struct {
		args []string
		hint string
	}{
		{[]string{"splits", "-pace", "4:30", "-dist", "10k"}, "rabbit -pace 4:30 -dist 10k"},
		{[]string{"pace", "-time", "45:30", "-dist", "10k"}, "rabbit -time 45:30 -dist 10k -only"},
	}
	for _, tt := range tests {
		err := run(tt.args, io.Discard)
		if err == nil || !strings.Contains(err.Error(), "removed in v0.4.0") || !strings.Contains(err.Error(), tt.hint) {
			t.Errorf("run(%q) error = %v, want removal message with %q", tt.args, err, tt.hint)
		}
	}
}

func TestRunOnlyRejectsTableFlags(t *testing.T) {
	for _, flag := range [][]string{{"-every", "5k"}, {"-halfway"}} {
		args := append([]string{"-pace", "4:30", "-dist", "10k", "-only"}, flag...)
		if err := run(args, io.Discard); err == nil || !strings.Contains(err.Error(), "-only") {
			t.Errorf("run(%q) error = %v, want -only conflict", args, err)
		}
	}
}

func TestRunHelpFlag(t *testing.T) {
	var buf strings.Builder
	if err := run([]string{"-pace", "4:30", "-h"}, &buf); err != nil {
		t.Errorf("-h returned error: %v", err)
	}
}

// TestBuildReportJSON pins the JSON field names web/app.js reads from
// the WebAssembly build.
func TestBuildReportJSON(t *testing.T) {
	r, md, err := buildReport([]string{"-pace", "4:30", "-dist", "5k", "-every", "2k", "-halfway", "-neg", "2"})
	if err != nil {
		t.Fatal(err)
	}
	if md {
		t.Error("md = true without -md")
	}
	b, err := json.Marshal(r)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{`"summary":`, `"label":"Time"`, `"calculated":true`, `"table":`, `"headers":`, `"rows":`, `"cells":`, `"highlight":true`, `"trend":`, `"trendCols":`} {
		if !strings.Contains(string(b), want) {
			t.Errorf("JSON is missing %s:\n%s", want, b)
		}
	}
}

func TestBuildReportHelp(t *testing.T) {
	if _, _, err := buildReport([]string{"-pace", "4:30", "-h"}); !errors.Is(err, flag.ErrHelp) {
		t.Errorf("buildReport(-h) error = %v, want flag.ErrHelp", err)
	}
}

func TestBuildReportIncline(t *testing.T) {
	field := func(r Report, label string) Field {
		for _, f := range r.Summary {
			if f.Label == label {
				return f
			}
		}
		return Field{}
	}

	// Just a pace and an incline: the pace is on the flat, and the pace
	// uphill, with its speed for the treadmill, is the answer.
	r, _, err := buildReport([]string{"-pace", "5:15", "-unit", "mi", "-incline", "6", "-mph"})
	if err != nil {
		t.Fatal(err)
	}
	if f := field(r, "Flat pace"); f.Value != "3:16 /km · 5:15 /mi" || f.Calculated {
		t.Errorf("Flat pace = %+v, want 3:16 /km · 5:15 /mi, as given", f)
	}
	if f := field(r, "Uphill pace"); f.Value != "4:09 /km · 6:40 /mi" || !f.Calculated {
		t.Errorf("Uphill pace = %+v, want 4:09 /km · 6:40 /mi, calculated", f)
	}
	if f := field(r, "Uphill speed"); f.Value != "9.0 mph" {
		t.Errorf("Uphill speed = %q, want 9.0 mph", f.Value)
	}
	if f := field(r, "Incline"); f.Value != "6%" {
		t.Errorf("Incline = %q, want 6%%", f.Value)
	}
	if r.Table != nil {
		t.Error("pace and incline alone made a table")
	}

	// With a distance too, it's an extra line on the usual report.
	r, _, err = buildReport([]string{"-pace", "4:30", "-dist", "10k", "-incline", "0"})
	if err != nil {
		t.Fatal(err)
	}
	if f := field(r, "Uphill pace"); f.Value != "4:30 /km · 7:15 /mi" || f.Calculated {
		t.Errorf("Uphill pace at 0%% = %+v, want the pace itself, not highlighted", f)
	}
	if r.Table == nil {
		t.Error("splits table missing with -incline")
	}

	// A list of inclines: a table of uphill paces, -unit first.
	r, _, err = buildReport([]string{"-pace", "5:15", "-unit", "mi", "-incline", "2, 6,10%", "-mph"})
	if err != nil {
		t.Fatal(err)
	}
	if f := field(r, "Uphill pace"); f.Value != "" {
		t.Errorf("Uphill pace line with a list of inclines: %q", f.Value)
	}
	want := &Table{
		Headers: []string{"Incline", "Pace /mi", "Pace /km", "MPH"},
		Rows: []Row{
			{Cells: []string{"2%", "5:43", "3:33", "10.5"}},
			{Cells: []string{"6%", "6:40", "4:09", "9.0"}},
			{Cells: []string{"10%", "7:37", "4:44", "7.9"}},
		},
	}
	if !reflect.DeepEqual(r.Table, want) {
		t.Errorf("incline table = %+v, want %+v", r.Table, want)
	}
	r, _, err = buildReport([]string{"-pace", "5:15", "-incline", "2,4", "-only"})
	if err != nil || r.Table != nil {
		t.Errorf("-only with a list of inclines: table %v, err %v; want no table", r.Table, err)
	}

	for _, args := range [][]string{
		{"-pace", "4:30", "-incline", "-1"},
		{"-pace", "4:30", "-incline", "2,x"},
		{"-pace", "4:30", "-incline", "2,16"},
		{"-pace", "4:30", "-incline", ""},
		{"-pace", "4:30", "-dist", "10k", "-incline", "2,4"},
		{"-pace", "4:30", "-incline", "16"},
		{"-time", "45:00", "-incline", "6"},
		{"-pace", "4:30", "-incline", "6", "-every", "5k"},
		{"-pace", "4:30", "-incline", "6", "-zones"},
	} {
		if _, _, err := buildReport(args); err == nil {
			t.Errorf("buildReport(%q) succeeded, want an error", args)
		}
	}
}
