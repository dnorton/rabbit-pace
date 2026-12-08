package main

import (
	"flag"
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// usageError is a mistake in how rabbit was run, with corrected commands
// built from the user's own arguments. Error gives both; the web app
// shows only msg, since its form builds the flags itself.
type usageError struct {
	msg   string
	fixes []fix
}

// fix is one way out of a usageError: what it does, and the command.
type fix struct {
	how  string   // e.g. "add a distance"
	args []string // the corrected arguments, without "rabbit"
	note string   // shown after the command, e.g. to mark stand-in values
}

func (e *usageError) Error() string {
	if len(e.fixes) == 0 {
		return e.msg
	}
	width := 0
	for _, f := range e.fixes {
		width = max(width, len(f.how)+1)
	}
	var b strings.Builder
	b.WriteString(e.msg)
	for _, f := range e.fixes {
		fmt.Fprintf(&b, "\n  %-*s  %s", width, f.how+":", shellCommand(f.args))
		if f.note != "" {
			fmt.Fprintf(&b, "   (%s)", f.note)
		}
	}
	return b.String()
}

// message returns err's text without any suggested commands.
func message(err error) string {
	if ue, ok := err.(*usageError); ok {
		return ue.msg
	}
	return err.Error()
}

// argFixer builds corrected commands from the arguments rabbit was given.
type argFixer struct {
	fs   *flag.FlagSet
	args []string
}

// add returns the arguments with more appended.
func (a argFixer) add(more ...string) []string {
	return append(slices.Clone(a.args), more...)
}

// drop returns the arguments without the named flags and their values.
func (a argFixer) drop(names ...string) []string {
	var out []string
	for i := 0; i < len(a.args); i++ {
		arg := a.args[i]
		name, hasValue := flagName(arg)
		if name == "" || !slices.Contains(names, name) {
			out = append(out, arg)
			continue
		}
		if f := a.fs.Lookup(name); f != nil && !hasValue && !isBoolFlag(f) {
			i++ // skip its value too
		}
	}
	return out
}

// replace returns the arguments with flag from renamed to to.
func (a argFixer) replace(from, to string) []string {
	out := slices.Clone(a.args)
	for i, arg := range out {
		if name, _ := flagName(arg); name == from {
			out[i] = strings.Replace(arg, from, to, 1)
		}
	}
	return out
}

// flagName returns the name of a flag argument ("-pace" or "--pace=8:00"
// gives "pace"), and whether it carries its value after "=". It returns
// "" for anything that isn't a flag.
func flagName(arg string) (string, bool) {
	if len(arg) < 2 || arg[0] != '-' || arg == "--" {
		return "", false
	}
	name := strings.TrimLeft(arg, "-")
	if i := strings.IndexByte(name, '='); i >= 0 {
		return name[:i], true
	}
	return name, false
}

func isBoolFlag(f *flag.Flag) bool {
	b, ok := f.Value.(interface{ IsBoolFlag() bool })
	return ok && b.IsBoolFlag()
}

var shellSafe = regexp.MustCompile(`^[A-Za-z0-9_.:/%+=@,-]+$`)

// shellCommand formats args as a rabbit command to paste into a shell.
func shellCommand(args []string) string {
	words := []string{"rabbit"}
	for _, a := range args {
		if !shellSafe.MatchString(a) {
			a = "'" + strings.ReplaceAll(a, "'", `'\''`) + "'"
		}
		words = append(words, a)
	}
	return strings.Join(words, " ")
}

// listFlags joins flag names as "-a", "-a and -b" or "-a, -b and -c".
func listFlags(names []string) string {
	dashed := make([]string, len(names))
	for i, n := range names {
		dashed[i] = "-" + n
	}
	if len(dashed) == 1 {
		return dashed[0]
	}
	return strings.Join(dashed[:len(dashed)-1], ", ") + " and " + dashed[len(dashed)-1]
}

// verb picks the singular or plural verb to follow listFlags(names).
func verb(names []string, one, many string) string {
	if len(names) == 1 {
		return one
	}
	return many
}

// closestFlag returns the defined flag nearest to name, if it's a likely
// typo (at most two edits away), or "".
func closestFlag(fs *flag.FlagSet, name string) string {
	best, bestDist := "", 3
	fs.VisitAll(func(f *flag.Flag) {
		if d := editDistance(name, f.Name); d < bestDist {
			best, bestDist = f.Name, d
		}
	})
	return best
}

// editDistance is the Levenshtein distance between a and b.
func editDistance(a, b string) int {
	prev := make([]int, len(b)+1)
	for j := range prev {
		prev[j] = j
	}
	for i := 1; i <= len(a); i++ {
		cur := make([]int, len(b)+1)
		cur[0] = i
		for j := 1; j <= len(b); j++ {
			cost := 1
			if a[i-1] == b[j-1] {
				cost = 0
			}
			cur[j] = min(prev[j]+1, cur[j-1]+1, prev[j-1]+cost)
		}
		prev = cur
	}
	return prev[len(b)]
}

// examples are stand-in values for suggested commands, in a sensible
// range for the unit.
type examples struct{ time, pace, dist string }

func examplesFor(unit string) examples {
	if u, err := ParseUnit(unit); err == nil && u == Mile {
		return examples{time: "45:00", pace: "8:00", dist: "10k"}
	}
	return examples{time: "45:00", pace: "5:00", dist: "10k"}
}

// checkCombination reports flags that don't work together, with
// corrected commands. set holds the flags given; time, pace and dist
// whether each of those was.
func checkCombination(a argFixer, set map[string]bool, unit string) error {
	ex := examplesFor(unit)
	hasTime, hasPace, hasDist := set["time"], set["pace"], set["dist"]
	given := 0
	for _, has := range []bool{hasTime, hasPace, hasDist} {
		if has {
			given++
		}
	}
	// given lists which of names were given, in that order.
	givenOf := func(names ...string) []string {
		var out []string
		for _, n := range names {
			if set[n] {
				out = append(out, n)
			}
		}
		return out
	}

	// A pace and an incline are enough for the flat-ground equivalent.
	paceOnly := set["incline"] && given == 1 && hasPace
	switch {
	case given == 3:
		return &usageError{"-time, -pace and -dist were all given, but rabbit works out one of them from the other two", []fix{
			{how: "drop -pace", args: a.drop("pace")},
			{how: "drop -time", args: a.drop("time")},
			{how: "drop -dist", args: a.drop("dist")},
		}}
	case paceOnly:
		extra := givenOf("every", "halfway", "fuel", "neg", "pos", "vdot", "equiv", "zones")
		if len(extra) == 0 {
			break
		}
		race := givenOf("vdot", "equiv", "zones")
		if len(race) == 0 {
			return &usageError{
				fmt.Sprintf("%s %s a distance or a time as well as -pace", listFlags(extra), verb(extra, "needs", "need")),
				[]fix{
					{how: "add a distance", args: a.add("-dist", ex.dist)},
					{how: "drop " + listFlags(extra), args: a.drop(extra...)},
				},
			}
		}
		// Don't offer a distance here: it would run, but rate a training
		// pace as if it were a race, which looks right and means nothing.
		// Point at the command that does give their VDOT instead.
		without := "without VDOT"
		if len(extra) > len(race) {
			without = "without " + listFlags(extra)
		}
		fromRace := []string{"-dist", ex.dist, "-time", ex.time}
		for _, r := range race {
			fromRace = append(fromRace, "-"+r)
		}
		return &usageError{
			"VDOT comes from a race result (a distance and your time for it), so a training pace can't give one",
			[]fix{
				{how: without, args: a.drop(extra...)},
				{how: "your VDOT, from a race", args: fromRace, note: "your race's distance and time"},
			},
		}
	case given == 2:
	case hasPace:
		return &usageError{"-pace needs a distance, a time or an incline to go with it", []fix{
			{how: "for the finish time, add a distance", args: a.add("-dist", ex.dist)},
			{how: "for the distance, add a time", args: a.add("-time", ex.time)},
			{how: "for the flat pace, add an incline", args: a.add("-incline", "6")},
		}}
	case hasTime:
		msg := "-time needs a distance or a pace to go with it"
		if set["incline"] {
			msg = "-incline needs a pace: give -pace, or a distance to work it out from -time"
		}
		return &usageError{msg, []fix{
			{how: "for the pace, add a distance", args: a.add("-dist", ex.dist)},
			{how: "for the distance, add a pace", args: a.add("-pace", ex.pace)},
		}}
	case hasDist:
		return &usageError{"-dist needs a time or a pace to go with it", []fix{
			{how: "for the pace, add a time", args: a.add("-time", ex.time)},
			{how: "for the finish time, add a pace", args: a.add("-pace", ex.pace)},
		}}
	default:
		return &usageError{"give two of -time, -pace and -dist, and rabbit works out the third", []fix{
			{how: "for the pace", args: a.add("-time", ex.time, "-dist", ex.dist)},
			{how: "for the finish time", args: a.add("-pace", ex.pace, "-dist", ex.dist)},
		}}
	}

	table := givenOf("every", "halfway", "fuel")
	if set["only"] && len(table) > 0 {
		return &usageError{
			fmt.Sprintf("-only leaves out the split table, which %s %s", listFlags(table), verb(table, "changes", "change")),
			[]fix{
				{how: "keep the table", args: a.drop("only")},
				{how: "drop " + listFlags(table), args: a.drop(table...)},
			},
		}
	}
	if set["equiv"] && set["zones"] {
		return &usageError{"-equiv and -zones each replace the split table, so pick one", []fix{
			{how: "race predictions", args: a.drop("zones")},
			{how: "training paces", args: a.drop("equiv")},
		}}
	}
	for _, name := range []string{"equiv", "zones"} {
		if !set[name] {
			continue
		}
		if clash := givenOf("only", "every", "halfway", "fuel"); len(clash) > 0 {
			return &usageError{
				fmt.Sprintf("-%s replaces the split table, so %s %s no effect", name, listFlags(clash), verb(clash, "has", "have")),
				[]fix{
					{how: "drop " + listFlags(clash), args: a.drop(clash...)},
					{how: "drop -" + name, args: a.drop(name)},
				},
			}
		}
	}
	if set["neg"] && set["pos"] {
		return &usageError{"-neg and -pos pull opposite ways, so pick one", []fix{
			{how: "negative split", args: a.drop("pos")},
			{how: "positive split", args: a.drop("neg")},
		}}
	}
	return nil
}
