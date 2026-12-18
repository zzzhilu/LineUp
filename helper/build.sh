#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
out="$PWD/.qa/helper"
app="$out/LineUp Helper.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources" "$out/AppIcon.iconset"
cp helper/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist" helper/Entitlements.plist
for size in 16 32 128 256 512; do
  for scale in 1 2; do
    suffix=""
    if [ "$scale" = 2 ]; then suffix="@2x"; fi
    sips -z "$((size*scale))" "$((size*scale))" icon-512.png --out "$out/AppIcon.iconset/icon_${size}x${size}${suffix}.png" >/dev/null
  done
done
iconutil -c icns "$out/AppIcon.iconset" -o "$app/Contents/Resources/AppIcon.icns"
for arch in arm64 x86_64; do
  xcrun swiftc -swift-version 5 -target "$arch-apple-macos13.0" -parse-as-library -O helper/Mac/*.swift -o "$out/$arch"
done
lipo -create "$out/arm64" "$out/x86_64" -output "$app/Contents/MacOS/LineUpHelper"
lipo "$app/Contents/MacOS/LineUpHelper" -verify_arch arm64 x86_64
codesign --force --sign - --entitlements helper/Entitlements.plist "$app"
codesign --verify --strict --verbose "$app"
version=$(plutil -extract CFBundleShortVersionString raw "$app/Contents/Info.plist")
ditto -c -k --keepParent "$app" "$out/LineUp-Helper-$version.zip"
