#!/usr/bin/env bash
# Usage: bash release.sh 1.0.0
# Tags the current commit as v1.0.0 and pushes it. GitHub then builds and publishes the release.
set -e

V="$1"
if [[ ! "$V" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Usage: bash release.sh 1.0.0"
  exit 1
fi

if ! git diff --quiet || ! git diff --cached --quiet; then
  echo "You have uncommitted changes. Commit them first."
  exit 1
fi

if git rev-parse "v$V" >/dev/null 2>&1; then
  echo "v$V already exists. Pick the next version number."
  exit 1
fi

git push origin main
git tag "v$V"
git push origin "v$V"
echo "Pushed v$V. Watch the build with: gh run watch"
