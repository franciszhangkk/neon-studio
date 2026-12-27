#!/bin/zsh
# Local catalogue check with a non-persistent WebKit rehearsal.
set -eu
cd "$(dirname "$0")/.."
mkdir -p .build/Modules
node Demo/Tests/BackdropTests.js
node Demo/Tests/DesktopRosterTests.js
swiftc -module-cache-path .build/Modules Demo/Native/StudioBook.swift Demo/Tests/LifeTests.swift -o .build/backdrop-life
.build/backdrop-life
swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/WindowBackdropSmoke.swift -o .build/windowproof-test
.build/windowproof-test --screenshots
