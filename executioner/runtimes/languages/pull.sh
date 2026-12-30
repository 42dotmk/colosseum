#!/bin/bash
# Downloads the runtime images. Usage: pull.sh [runtime...], all of them by default
cd "$(dirname "$0")" || exit 1
[ $# -gt 0 ] || set -- $(ls -d */ | tr -d /)
for runtime in "$@"; do
  docker pull "ghcr.io/42dotmk/colosseum-executioner-$runtime:latest" || exit 1
done
