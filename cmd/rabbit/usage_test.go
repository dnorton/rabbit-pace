package main

import (
	"errors"
	"flag"
	"io"
	"slices"
	"strings"
	"testing"
)

// TestUsageErrorFixesRun checks that each mistake gets suggestions, and
// that every suggested command works.
func TestUsageErrorFixesRun(t *testing.T) {
	for _, args := range [][]string{
		{},
		{"-unit", "mi"},
		{"-pace", "8:30"},
		{"-time", "45:00"},
		{"-dist", "10k"},
		{"-time", "45:00", "-incline", "6"},
		{"-time", "45:00", "-pace", "4:30", "-dist", "10k"},
		{"-pace", "8:30", "-incline", "3", "-unit", "mi", "-vdot"},
		{"-pace", "8:30", "-incline", "3", "-equiv", "-every", "5k"},
		{"-pace", "8:30", "-incline", "3", "-halfway", "-neg", "2"},
		{"-time", "45:00", "-dist", "10k", "-only", "-every", "2 miles"},
		{"-time", "45:00", "-dist", "10k", "-equiv", "-zones"},
		{"-time", "45:00", "-dist", "10k", "-zones", "-fuel=30min"},
		{"-pace", "4:30", "-dist", "half", "-neg", "2", "-pos", "2"},
		{"-time", "45:00", "-dist", "10k", "-zone"},
		{"--time=45:00", "-dist", "10k", "-mhp"},
	} {
		_, _, err := buildReport(args)
		var ue *usageError
		if !errors.As(err, &ue) || len(ue.fixes) == 0 {
			t.Errorf("buildReport(%q) error = %v, want suggested fixes", args, err)
			continue
		}
		for _, f := range ue.fixes {
			if _, _, err := buildReport(f.args); err != nil {
				t.Errorf("for %q, suggestion %q (%q) fails: %v", args, f.how, f.args, err)
			}
		}
	}
}

// A training pace mustn't be passed off as a race to get a VDOT.
func TestVDOTWithoutRaceExplains(t *testing.T) {
	args := []string{"-pace", "8:30", "-incline", "3", "-unit", "mi", "-vdot"}
	_, _, err := buildReport(args)
	var ue *usageError
	if !errors.As(err, &ue) {
		t.Fatalf("error = %v, want a usageError", err)
	}
	if !strings.Contains(ue.msg, "race result") {
		t.Errorf("message %q doesn't explain that VDOT needs a race", ue.msg)
	}
	for _, f := range ue.fixes {
		if slices.Contains(f.args, "-pace") && slices.Contains(f.args, "-vdot") {
			t.Errorf("suggestion %q rates the training pace as a race: %q", f.how, f.args)
		}
	}
	want := "  without VDOT:            rabbit -pace 8:30 -incline 3 -unit mi\n" +
		"  your VDOT, from a race:  rabbit -dist 10k -time 45:00 -vdot   (your race's distance and time)"
	if !strings.HasSuffix(err.Error(), want) {
		t.Errorf("error =\n%s\nwant it to end with\n%s", err, want)
	}
	if got := message(err); strings.Contains(got, "\n") {
		t.Errorf("message() = %q, want just the one line for the web app", got)
	}
}

func TestArgFixerDrop(t *testing.T) {
	fs := flag.NewFlagSet("t", flag.ContinueOnError)
	fs.String("every", "", "")
	fs.Bool("only", false, "")
	fs.String("dist", "", "")
	a := argFixer{fs, []string{"-dist", "10k", "-every", "2 miles", "-only", "--every=5k", "-only=true"}}
	if got, want := a.drop("every"), []string{"-dist", "10k", "-only", "-only=true"}; !slices.Equal(got, want) {
		t.Errorf("drop(every) = %q, want %q", got, want)
	}
	if got, want := a.drop("only"), []string{"-dist", "10k", "-every", "2 miles", "--every=5k"}; !slices.Equal(got, want) {
		t.Errorf("drop(only) = %q, want %q", got, want)
	}
}

func TestShellCommand(t *testing.T) {
	got := shellCommand([]string{"-every", "2 miles", "-dist", "it's", "-time", "3:00:00"})
	want := `rabbit -every '2 miles' -dist 'it'\''s' -time 3:00:00`
	if got != want {
		t.Errorf("shellCommand = %s, want %s", got, want)
	}
}

func TestClosestFlag(t *testing.T) {
	fs := flag.NewFlagSet("t", flag.ContinueOnError)
	fs.SetOutput(io.Discard)
	for _, n := range []string{"zones", "equiv", "mph", "kph"} {
		fs.Bool(n, false, "")
	}
	for typo, want := range map[string]string{"zone": "zones", "equv": "equiv", "mhp": "mph", "banana": ""} {
		if got := closestFlag(fs, typo); got != want {
			t.Errorf("closestFlag(%q) = %q, want %q", typo, got, want)
		}
	}
}
