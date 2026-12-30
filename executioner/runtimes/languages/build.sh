#!/bin/bash
# Builds the runtime images. Usage: build.sh [runtime...], all of them by default
cd "$(dirname "$0")" || exit 1
[ $# -gt 0 ] || set -- $(ls -d */ | tr -d /)
for runtime in "$@"; do
  echo "Building $runtime"
  docker build -t "ghcr.io/42dotmk/colosseum-executioner-$runtime:latest" -f "$runtime/Dockerfile" .. || exit 1
done
