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

arch="$(printenv STILLROOM_ARCH || true)"
public_key="$(printenv STILLROOM_SPARKLE_PUBLIC_KEY || true)"
identity="$(printenv STILLROOM_SIGNING_IDENTITY || true)"
case "$arch" in ""|universal|x86_64|arm64) ;; *) echo "Set STILLROOM_ARCH to universal, x86_64 or arm64." >&2; exit 1 ;; esac
sdk="$(xcrun --sdk macosx --show-sdk-path)"
build="$PWD/build"
mkdir -p "$build"
stage="$(mktemp -d "$build/.stillroom.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
bundle="$stage/Stillroom.app"
resources="$bundle/Contents/Resources"
plist="$bundle/Contents/Info.plist"
mkdir -p "$bundle/Contents/MacOS" "$resources"
cp mac/Info.plist "$plist"
/usr/bin/ditto app "$resources/app"
cp mac/Stillroom.icns "$resources/Stillroom.icns"

sparkle_flags=()
if [[ -n "$public_key" ]]; then
  if ! [[ "$public_key" =~ ^[A-Za-z0-9+/]{43}=$ ]]; then
    echo "STILLROOM_SPARKLE_PUBLIC_KEY must be a base64 Sparkle public key." >&2
    exit 1
  fi
  sparkle="$(scripts/fetch-sparkle.sh)"
  mkdir "$bundle/Contents/Frameworks"
  /usr/bin/ditto "$sparkle/Sparkle.framework" "$bundle/Contents/Frameworks/Sparkle.framework"
  cp "$sparkle/LICENSE" "$resources/Sparkle-LICENSE.txt"
  /usr/libexec/PlistBuddy -c "Add :SUFeedURL string https://raw.githubusercontent.com/uhm-j4ke/StillRoom/main/updates/appcast.xml" "$plist"
  /usr/libexec/PlistBuddy -c "Add :SUPublicEDKey string $public_key" "$plist"
  /usr/libexec/PlistBuddy -c "Add :SUVerifyUpdateBeforeExtraction bool true" "$plist"
  /usr/libexec/PlistBuddy -c "Add :SUAllowsAutomaticUpdates bool false" "$plist"
  /usr/libexec/PlistBuddy -c "Add :SUEnableAutomaticChecks bool false" "$plist"
  sparkle_flags=(-DSTILLROOM_ENABLE_SPARKLE -F "$sparkle" -framework Sparkle '-Wl,-rpath,@executable_path/../Frameworks')
fi

compile() {
  xcrun --sdk macosx clang -fobjc-arc -fblocks -Wall -Wextra -Werror=unguarded-availability-new \
    -isysroot "$sdk" -arch "$1" "-mmacosx-version-min=$2" \
    -framework AppKit -framework WebKit -framework PDFKit -framework QuartzCore \
    "${sparkle_flags[@]+"${sparkle_flags[@]}"}" -o "$3" mac/main.m
}
exe="$bundle/Contents/MacOS/Stillroom"
if [[ "$arch" == "x86_64" ]]; then
  compile x86_64 10.15 "$exe"
elif [[ "$arch" == "arm64" ]]; then
  compile arm64 11.0 "$exe"
else
  compile x86_64 10.15 "$stage/Stillroom-intel"
  compile arm64 11.0 "$stage/Stillroom-arm"
  xcrun lipo -create "$stage/Stillroom-intel" "$stage/Stillroom-arm" -output "$exe"
fi

sign_opts=(--force --sign -)
if [[ -n "$identity" ]]; then
  sign_opts=(--force --timestamp --options runtime --sign "$identity")
fi
if [[ -n "$identity" && -n "$public_key" ]]; then
  framework="$bundle/Contents/Frameworks/Sparkle.framework/Versions/B"
  /usr/bin/codesign "${sign_opts[@]}" "$framework/Autoupdate"
  while IFS= read -r -d '' nested; do
    /usr/bin/codesign "${sign_opts[@]}" "$nested"
  done < <(find "$framework" -depth -type d \( -name '*.xpc' -o -name '*.app' \) -print0)
  /usr/bin/codesign "${sign_opts[@]}" "$framework"
fi
/usr/bin/codesign "${sign_opts[@]}" "$bundle"
/usr/bin/codesign --verify --deep --strict "$bundle"
/usr/bin/ditto -c -k --keepParent "$bundle" "$stage/Stillroom-macOS.zip"

if [[ -e "$build/Stillroom.app" ]]; then mv "$build/Stillroom.app" "$stage/replaced.app"; fi
if ! mv "$bundle" "$build/Stillroom.app"; then
  if [[ -e "$stage/replaced.app" ]]; then mv "$stage/replaced.app" "$build/Stillroom.app"; fi
  exit 1
fi
mv "$stage/Stillroom-macOS.zip" "$build/Stillroom-macOS.zip"
printf 'Built %s\nPackaged %s\n' "$build/Stillroom.app" "$build/Stillroom-macOS.zip"
