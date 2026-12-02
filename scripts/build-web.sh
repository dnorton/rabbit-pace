#!/bin/sh
# Builds the web app's WebAssembly engine into web/, next to the static
# files. Serve the folder to try it: python3 -m http.server -d web
set -eu

cd "$(dirname "$0")/.."
version=${RABBIT_VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo dev)}
version=${version#v}

GOOS=js GOARCH=wasm go build -trimpath -ldflags "-X main.version=$version" -o web/rabbit.wasm ./cmd/rabbit
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/wasm_exec.js
echo "built web/rabbit.wasm ($version)"
