#!/bin/sh
# Builds the web app's WebAssembly engine into web/, next to the static
# files. Serve the folder to try it: python3 -m http.server -d web
set -eu

cd "$(dirname "$0")/.."
version=${RABBIT_VERSION:-$(git describe --tags --always --dirty 2>/dev/null || echo dev)}
version=${version#v}

GOOS=js GOARCH=wasm go build -trimpath -ldflags "-X main.version=$version" -o web/rabbit.wasm ./cmd/rabbit
cp "$(go env GOROOT)/lib/wasm/wasm_exec.js" web/wasm_exec.js

# Stamp the version into the service worker, so each deploy installs as a
# new version and replaces the cached app whole (see web/sw.js). Only in
# CI, to leave the checked-in file alone locally.
if [ -n "${CI:-}" ]; then
  sed -i "s/^const VERSION = \".*\";/const VERSION = \"$version\";/" web/sw.js
  grep -q "^const VERSION = \"$version\";" web/sw.js || { echo "couldn't stamp web/sw.js" >&2; exit 1; }
fi
echo "built web/rabbit.wasm ($version)"
