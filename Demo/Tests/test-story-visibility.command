#!/bin/zsh
set -eu
cd "$(dirname "$0")/../.."
mkdir -p .build/Modules
swiftc -module-cache-path .build/Modules -parse-as-library \
  Demo/Native/StudioBook.swift Demo/Tests/StorySmoke.swift -o .build/story-smoke
.build/story-smoke --all-stage
