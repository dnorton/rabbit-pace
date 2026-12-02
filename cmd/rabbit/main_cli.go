//go:build !(js && wasm)

package main

import (
	"fmt"
	"os"

	"github.com/charmbracelet/colorprofile"
)

func main() {
	// colorprofile drops or downgrades colours to suit the terminal, and
	// strips them entirely when output is piped or NO_COLOR is set.
	out := colorprofile.NewWriter(os.Stdout, os.Environ())
	if err := run(os.Args[1:], out); err != nil {
		fmt.Fprintln(os.Stderr, "rabbit:", err)
		os.Exit(1)
	}
}
