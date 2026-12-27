#!/bin/zsh
# Standalone offline preview only. No real controller, save store or connectors.
set -eu
cd "$(dirname "$0")/../.."
app="$PWD/.build/LanguagePreview.app"
if [[ -e "$app" || -L "$app" ]]; then
  echo "Move the previous .build/LanguagePreview.app before rebuilding." >&2
  exit 1
fi
contents="$app/Contents"
mkdir -p .build/Modules "$contents/MacOS" "$contents/Resources/Web"
swiftc -target "$(uname -m)-apple-macos14.0" -module-cache-path .build/Modules \
  Demo/Native/StudioLanguage.swift Demo/Tests/LanguagePreview.swift \
  -o "$contents/MacOS/LanguagePreview"
cp -X Demo/Web/* "$contents/Resources/Web/"
node scripts/localize.cjs "$contents/Resources/Web"
for name in index.html desktop.html desktopCat.html desktopControls.js desktopRoster.js; do
  [[ -s "$contents/Resources/Web/en-$name" ]]
done
cp -X Demo/Studio.icns "$contents/Resources/"
cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.neonstudio.offline-preview</string>
<key>CFBundleName</key><string>Neon Studio Preview</string>
<key>CFBundleDisplayName</key><string>Neon Studio Preview</string>
<key>CFBundleExecutable</key><string>LanguagePreview</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>CFBundleIconFile</key><string>Studio.icns</string>
<key>NSPrincipalClass</key><string>NSApplication</string>
</dict></plist>
PLIST
codesign --force --sign - "$app"
codesign --verify --deep --strict "$app"
echo "$app"
