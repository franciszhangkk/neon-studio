#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
/usr/bin/python3 -B Demo/CindyBridge/pack.py
name="霓虹工作室"
app="$PWD/$name.app"
flags=()
sources=(Demo/Native/*.swift)
if [[ "${1:-}" == "--smoke" ]]; then
  app="$PWD/.build/StudioTest.app"
  flags+=(-D STUDIO_TEST)
  sources+=(Demo/Tests/MarkdownSmoke.swift)
  sources+=(Demo/Tests/OneSmoke.swift)
  sources+=(Demo/Tests/PictureSmoke.swift)
  sources+=(Demo/Tests/VideoSmoke.swift)
  sources+=(Demo/Tests/CindyTests.swift Demo/Tests/UISmoke.swift Demo/Tests/ArchivePreview.swift Demo/Tests/CastPreview.swift Demo/Tests/DeskPreview.swift Demo/Tests/MeetingSmoke.swift Demo/Tests/LeisureSmoke.swift Demo/Tests/UsageSmoke.swift)
elif [[ "${1:-}" == "--candidate" ]]; then
  # Production code and resources, without replacing a running installation.
  app="$PWD/.build/StudioCandidate.app"
elif [[ "${1:-}" == "--plugin-candidate" ]]; then
  app="$PWD/.build/StudioPluginCandidate.app"
  flags+=(-D STUDIO_BUNDLED_PYTHON)
fi
contents="$app/Contents"
node scripts/backdrops.cjs
/usr/bin/python3 -B Demo/CindyBridge/pack.py --check
mkdir -p .build/Modules "$contents/MacOS" "$contents/Resources/Web"
# Keep the executable's deployment target aligned with LSMinimumSystemVersion.
swiftc -target "$(uname -m)-apple-macos14.0" -module-cache-path .build/Modules "${flags[@]}" "${sources[@]}" -o .build/StudioHost
# Replace the executable atomically so an open window keeps its mapped binary.
cp .build/StudioHost "$contents/MacOS/.Studio-$$"
mv -f "$contents/MacOS/.Studio-$$" "$contents/MacOS/Studio"
cp Demo/Web/* "$contents/Resources/Web/"
mkdir -p "$contents/Resources/Music"
cp Demo/Music/*.m4a "$contents/Resources/Music/"
node scripts/localize.cjs "$contents/Resources/Web"
if [[ "${1:-}" != "--smoke" ]]; then
  mkdir -p "$contents/Resources/"{en,zh-Hans}.lproj
  cat > "$contents/Resources/en.lproj/InfoPlist.strings" <<'EN'
"CFBundleDisplayName" = "Neon Studio";
"CFBundleName" = "Neon Studio";
"NSDesktopFolderUsageDescription" = "Neon Studio reads its bundled map and animation assets.";
EN
  cat > "$contents/Resources/zh-Hans.lproj/InfoPlist.strings" <<'ZH'
"CFBundleDisplayName" = "霓虹工作室";
"CFBundleName" = "霓虹工作室";
"NSDesktopFolderUsageDescription" = "工作室读取应用自带的地图和动画素材。";
ZH
fi
# Retire both generated resources when rebuilding a pre-merge application.
for old in StudioStatus StudioDiscussion StudioDiscussionOpus; do
  if [[ -f "$contents/Resources/$old.cindy" ]]; then
    mkdir -p .build/legacy-cindy-1.1
    mv "$contents/Resources/$old.cindy" ".build/legacy-cindy-1.1/$old-bundled.zip"
  fi
done
cp Demo/CindyBridge/NeonStudio.cindy "$contents/Resources/"
cp Demo/DeepSeek启动.command Demo/Antigravity登录.command Demo/Codex审批连接启动.command "$contents/Resources/"
mkdir -p "$contents/Resources/Discussion"
cp Demo/Discussion/deepseek.cjs "$contents/Resources/Discussion/"
cp Demo/Discussion/{discuss,handoffs,replies,gemini,codex_guest,dispatch_io,dispatch_approvals,codex_dispatch,deepseek_dispatch,cindy_dispatch,cindy_receipt,cindy_host,antigravity_host,antigravity_dispatch,setup_project}.py "$contents/Resources/Discussion/"
cp Demo/Discussion/{project_registry,collaboration_policy,connector_session,preset_cleanup}.py "$contents/Resources/Discussion/"
cp Demo/Discussion/deepseek_host.{py,mjs} "$contents/Resources/Discussion/"
cp Demo/Discussion/{collaboration_client,collaboration_context}.py "$contents/Resources/Discussion/"
cp Demo/Discussion/handoff_summary.{py,json} "$contents/Resources/Discussion/"
cp Demo/Discussion/codex_desktop_{relay,approvals}.py "$contents/Resources/Discussion/"
cp Demo/Discussion/codex_desktop_transport.cjs "$contents/Resources/Discussion/"
cp Demo/Discussion/Gemini登录.command Demo/Discussion/gemini.py "$contents/Resources/"
cat > "$contents/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
<key>CFBundleIdentifier</key><string>local.neonstudio.dev</string>
<key>CFBundleName</key><string>霓虹工作室</string>
<key>CFBundleDisplayName</key><string>霓虹工作室</string>
<key>CFBundleExecutable</key><string>Studio</string>
<key>CFBundleVersion</key><string>29</string>
<key>CFBundleShortVersionString</key><string>1.8.15</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSMinimumSystemVersion</key><string>14.0</string>
<key>LSMultipleInstancesProhibited</key><true/>
<key>NSHighResolutionCapable</key><true/>
<key>NSPrincipalClass</key><string>NSApplication</string>
<key>CFBundleIconFile</key><string>Studio.icns</string>
<key>NSDesktopFolderUsageDescription</key><string>工作室读取应用自带的地图和动画素材。</string>
</dict>
</plist>
PLIST
if [[ -f Demo/Studio.icns ]]; then
  cp Demo/Studio.icns "$contents/Resources/"
fi
if [[ "${1:-}" == "--smoke" ]]; then
  plutil -replace CFBundleName -string NeonUITest "$contents/Info.plist"
  plutil -replace CFBundleDisplayName -string NeonUITest "$contents/Info.plist"
  plutil -replace CFBundleIdentifier -string local.neonstudio.dev.test "$contents/Info.plist"
fi
if [[ "${1:-}" == "--plugin-candidate" ]]; then
  # The plugin is self-contained; never install Python into the user's system.
  /usr/bin/python3 -B Demo/CindyFull/embed-python.py --app "$app"
  touch "$contents/Resources/BundledPython.required"
fi
codesign --force --sign - "$app"
codesign --verify "$app"
echo "$app"
