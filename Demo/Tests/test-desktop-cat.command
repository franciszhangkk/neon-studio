#!/bin/zsh
set -eu
cd "$(dirname "$0")/../.."
app="$PWD/.build/cat-tests/DesktopCatTests.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources/Web" .build/Modules
swiftc -D DESKTOP_TEST -parse-as-library -module-cache-path .build/Modules \
  Demo/Native/StudioLanguage.swift Demo/Native/DesktopCatState.swift Demo/Native/DesktopCat.swift Demo/Tests/DesktopCatTests.swift \
  -o "$app/Contents/MacOS/DesktopCatTests"
cp Demo/Web/{desktopCat.html,desktopCat.js,catLounge.js} "$app/Contents/Resources/Web/"
cat > "$app/Contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.neon.cat-tests</string>
<key>CFBundleName</key><string>DesktopCatTests</string>
<key>CFBundleExecutable</key><string>DesktopCatTests</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>NSHighResolutionCapable</key><true/>
</dict></plist>
PLIST
codesign --force --sign - "$app"
if [[ "${1:-}" == "--fullscreen" ]]; then
  probe="$PWD/.build/cat-tests/FullScreenSpaceProbe.app"
  mkdir -p "$probe/Contents/MacOS"
  swiftc -parse-as-library -module-cache-path .build/Modules Demo/Tests/FullScreenSpaceProbe.swift -o "$probe/Contents/MacOS/FullScreenSpaceProbe"
  cp "$app/Contents/Info.plist" "$probe/Contents/Info.plist"
  plutil -replace CFBundleIdentifier -string local.neon.cat-fullscreen-probe "$probe/Contents/Info.plist"
  plutil -replace CFBundleName -string FullScreenSpaceProbe "$probe/Contents/Info.plist"
  plutil -replace CFBundleExecutable -string FullScreenSpaceProbe "$probe/Contents/Info.plist"
  codesign --force --sign - "$probe"
fi
"$app/Contents/MacOS/DesktopCatTests" "$@"
