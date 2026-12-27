#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
mkdir -p .build/Modules
# All three harnesses use nonpersistent WebKit sessions and isolated fixtures.
# StorySmoke saves only a temporary ledger; none loads the real App controller.
swiftc -module-cache-path .build/Modules -parse-as-library Demo/Native/StudioBook.swift Demo/Tests/StorySmoke.swift -o .build/story-smoke
.build/story-smoke
swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/GuideSmoke.swift -o .build/guide-smoke
.build/guide-smoke
swiftc -module-cache-path .build/Modules -parse-as-library Demo/Tests/OnboardingSmoke.swift -o .build/onboarding-smoke
.build/onboarding-smoke
