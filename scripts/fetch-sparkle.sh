#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

version=2.9.6
checksum=52bf9e88cdd972fc0c81501377a880e90d47031bd8ca5462488f843e2609e192
destination="$PWD/.Sparkle/$version"
if [[ -d "$destination/Sparkle.framework" && -x "$destination/bin/sign_update" && -f "$destination/.archive-sha256" && "$(cat "$destination/.archive-sha256")" == "$checksum" ]]; then
  printf '%s\n' "$destination"
  exit 0
fi
mkdir -p "$PWD/.Sparkle"
temp="$(mktemp -d "$PWD/.Sparkle/download.XXXXXX")"
trap 'rm -rf "$temp"' EXIT
curl --fail --location --silent --show-error --retry 3 \
  "https://github.com/sparkle-project/Sparkle/releases/download/$version/Sparkle-$version.tar.xz" \
  --output "$temp/Sparkle.tar.xz"
printf '%s  %s\n' "$checksum" "$temp/Sparkle.tar.xz" | shasum -a 256 --check >&2
mkdir "$temp/dist"
tar -xJf "$temp/Sparkle.tar.xz" -C "$temp/dist"
test -d "$temp/dist/Sparkle.framework"
test -x "$temp/dist/bin/sign_update"
printf '%s\n' "$checksum" > "$temp/dist/.archive-sha256"
if [[ -e "$destination" ]]; then
  printf 'Remove the incomplete cache at %s before retrying.\n' "$destination" >&2
  exit 1
fi
mv "$temp/dist" "$destination"
printf '%s\n' "$destination"
