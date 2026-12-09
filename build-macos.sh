#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"

if [[ "$(uname -s)" != Darwin ]]; then
  echo "Stillroom requires macOS and an Apple macOS SDK to build." >&2
  exit 1
fi
if ! xcrun --find clang >/dev/null || ! xcrun --sdk macosx --show-sdk-path >/dev/null; then
  echo "Install Xcode or the Apple Command Line Tools, then run this script again." >&2
  exit 1
fi

arch=universal
if [ "$(printenv STILLROOM_ARCH || true)" != "" ]; then arch="$STILLROOM_ARCH"; fi
case "$arch" in universal|x86_64|arm64) ;; *) echo "Set STILLROOM_ARCH to universal, x86_64 or arm64." >&2; exit 1 ;; esac
sdk="$(xcrun --sdk macosx --show-sdk-path)"
build="$PWD/build"
bundle="$build/Stillroom.app"
resources="$bundle/Contents/Resources"
mkdir -p "$bundle/Contents/MacOS" "$resources"
cp mac/Info.plist "$bundle/Contents/Info.plist"
/usr/bin/ditto app "$resources/app"
cp mac/Stillroom.icns "$resources/Stillroom.icns"

compile() {
  xcrun --sdk macosx clang -fobjc-arc -fblocks -Wall -Wextra -Werror=unguarded-availability-new \
    -isysroot "$sdk" -arch "$1" "-mmacosx-version-min=$2" \
    -framework AppKit -framework WebKit -framework PDFKit -framework QuartzCore \
    -o "$3" mac/main.m
}

if [[ "$arch" == universal ]]; then
  compile x86_64 10.15 "$build/Stillroom-intel"
  compile arm64 11.0 "$build/Stillroom-arm"
  xcrun lipo -create "$build/Stillroom-intel" "$build/Stillroom-arm" -output "$bundle/Contents/MacOS/Stillroom"
elif [[ "$arch" == x86_64 ]]; then
  compile x86_64 10.15 "$bundle/Contents/MacOS/Stillroom"
else
  compile arm64 11.0 "$bundle/Contents/MacOS/Stillroom"
fi

/usr/bin/codesign --force --sign - "$bundle"
/usr/bin/ditto -c -k --keepParent "$bundle" "$build/Stillroom-macOS.zip"
printf 'Built %s\nPackaged %s\n' "$bundle" "$build/Stillroom-macOS.zip"
