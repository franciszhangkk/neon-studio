#!/bin/zsh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p .build/Modules
scope=$(mktemp -d "$PWD/.build/locale-tests.XXXXXX")
trap 'rm -rf "$scope"' EXIT
mkdir -p "$scope/Web"
swiftc -module-cache-path .build/Modules Demo/Native/StudioLanguage.swift Demo/Tests/StudioLanguageTests.swift -o "$scope/check"
touch "$scope/Web"/en-{index.html,desktop.html,desktopCat.html,desktopControls.js}
# Missing even one required asset must keep every window on the Chinese UI.
"$scope/check" -studioLanguage en
touch "$scope/Web/en-desktopRoster.js"
"$scope/check" -studioLanguage en --expect-english
"$scope/check" -studioLanguage zh
