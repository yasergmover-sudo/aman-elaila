#!/bin/sh
# يبني نسخة ويندوز للكمبيوتر ونسخة الريلاي.
set -e
cd "$(dirname "$0")"
mkdir -p dist
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/amanpc.exe ./cmd/amanpc
CGO_ENABLED=0 GOOS=windows GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/amanrelay-windows.exe ./cmd/amanrelay
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/amanrelay-linux ./cmd/amanrelay
CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -trimpath -ldflags="-s -w" -o dist/amanpc-linux ./cmd/amanpc
ls -l dist
