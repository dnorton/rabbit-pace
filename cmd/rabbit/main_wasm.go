//go:build js && wasm

// The WebAssembly build powers the web app in web/. Rather than a main
// loop it exposes one function to JavaScript, so the app and the CLI
// share the same calculations, validation and formatting.

package main

import (
	"encoding/json"
	"strings"
	"syscall/js"
)

func main() {
	js.Global().Set("rabbit", js.ValueOf(map[string]any{
		"version": currentVersion(),
		"calc":    js.FuncOf(calcJS),
	}))
	select {} // keep the Go runtime alive for calls from JavaScript
}

// calcJS is rabbit.calc(args) in JavaScript. It takes the same flags as
// the CLI, as an array of strings, and returns a JSON string: either
// {"report": ..., "markdown": "..."} or {"error": "..."}.
func calcJS(_ js.Value, argv []js.Value) any {
	var args []string
	if len(argv) > 0 {
		for i := range argv[0].Length() {
			args = append(args, argv[0].Index(i).String())
		}
	}

	res := map[string]any{}
	if r, _, err := buildReport(args); err != nil {
		res["error"] = message(err) // the form builds the flags, so no suggested commands
	} else {
		var md strings.Builder
		r.WriteMarkdown(&md)
		res["report"], res["markdown"] = r, md.String()
	}
	b, err := json.Marshal(res)
	if err != nil {
		return `{"error":"internal error encoding the result"}`
	}
	return string(b)
}
