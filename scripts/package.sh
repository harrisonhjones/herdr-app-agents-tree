#!/bin/sh
# Builds what a person installs, into OUT_DIR:
#   <name>.zip     mods/<name>/ and layouts/<name>.json, laid out like the herdr-app home
#                  so it unzips straight into it
#   checksums.txt  its SHA-256
# Only committed files go in (git archive), so herdr-app's generated gpui-kit.d.ts,
# herdr.d.ts and jsconfig.json never do. The tests are left out too.
# Usage: scripts/package.sh <name> <out-dir>
set -eu
name="$1"
out="$2"
mkdir -p "$out"
git archive --format=zip -o "$out/$name.zip" HEAD -- \
  "mods/$name" "layouts/$name.json" ":(exclude)mods/$name/*.test.mjs"
files="$(unzip -Z1 "$out/$name.zip")"
printf '%s\n' "$files"
if printf '%s\n' "$files" | grep -E '\.d\.ts$|jsconfig\.json$|\.test\.mjs$'; then
  echo "error: generated or test files in the zip" >&2
  exit 1
fi
printf '%s\n' "$files" | grep -qx "mods/$name/main.js" || { echo "error: mods/$name/main.js missing" >&2; exit 1; }
printf '%s\n' "$files" | grep -qx "layouts/$name.json" || { echo "error: layouts/$name.json missing" >&2; exit 1; }
(cd "$out" && sha256sum "$name.zip" > checksums.txt && cat checksums.txt)
