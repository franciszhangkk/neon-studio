#!/bin/zsh
set -eu
cd "$(dirname "$0")/.."
/usr/bin/python3 -B Demo/CindyBridge/pack.py
node Demo/Tests/LocalizationTests.cjs
zsh Demo/Tests/test-studio-language.command
node Demo/Tests/BackdropTests.js
mkdir -p .build/Modules
swiftc -module-cache-path .build/Modules Demo/Native/StudioPython.swift Demo/Tests/StudioPythonTests.swift -o .build/studio-python-test
.build/studio-python-test
swiftc -D STUDIO_BUNDLED_PYTHON -module-cache-path .build/Modules Demo/Native/StudioPython.swift Demo/Tests/StudioPythonTests.swift -o .build/studio-python-bundled-test
.build/studio-python-bundled-test
swiftc -module-cache-path .build/Modules Demo/Native/DesktopLayout.swift Demo/Tests/DesktopLayoutTests.swift -o .build/desktop-layout-test
.build/desktop-layout-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioBook.swift Demo/Tests/BookTests.swift -o .build/book-test
.build/book-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioBook.swift Demo/Tests/DecorTests.swift -o .build/decor-test
.build/decor-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioBook.swift Demo/Tests/LifeTests.swift -o .build/life-test
.build/life-test
swiftc -module-cache-path .build/Modules Demo/Native/{StudioBook,StudioMusic}.swift Demo/Tests/StudioMusicTests.swift -o .build/music-test
.build/music-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioBook.swift Demo/Tests/StoryTests.swift -o .build/story-test
.build/story-test
swiftc -module-cache-path .build/Modules Demo/Native/{StudioBook,AwayReport}.swift Demo/Tests/AwayReportTests.swift -o .build/away-report-test
.build/away-report-test
swiftc -D AWAY_REPORT_TEST -module-cache-path .build/Modules Demo/Native/{StudioBook,AwayReport,AwayClock}.swift Demo/Tests/AwayClockTests.swift -o .build/away-clock-test
.build/away-clock-test
swiftc -module-cache-path .build/Modules Demo/Native/DeliveryPreview.swift Demo/Tests/DeliveryPreviewTests.swift -o .build/delivery-preview-test
.build/delivery-preview-test
swiftc Demo/Native/CodexIndex.swift -module-cache-path .build/Modules Demo/Native/CodexReader.swift Demo/Tests/ReaderTests.swift -o .build/reader-test
.build/reader-test
swiftc Demo/Native/CodexIndex.swift -module-cache-path .build/Modules Demo/Native/Transcript.swift Demo/Tests/TranscriptTests.swift -o .build/dialogue-test
.build/dialogue-test
swiftc -module-cache-path .build/Modules Demo/Native/TaskFocus.swift Demo/Tests/TaskFocusTests.swift -o .build/task-focus-test
.build/task-focus-test
swiftc -module-cache-path .build/Modules Demo/Native/LocalRaster.swift Demo/Tests/LocalRasterTests.swift -o .build/local-raster-test
.build/local-raster-test
swiftc -module-cache-path .build/Modules Demo/Native/LocalVideo.swift Demo/Tests/LocalVideoTests.swift -o .build/local-video-test
.build/local-video-test
swiftc -module-cache-path .build/Modules Demo/Native/{ConversationPictures,LocalRaster}.swift Demo/Tests/ConversationPicturesTests.swift -o .build/conversation-pictures-test
.build/conversation-pictures-test
swiftc -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook}.swift Demo/Tests/StudioFloorTests.swift -o .build/floor-test
.build/floor-test
swiftc Demo/Native/CodexIndex.swift -module-cache-path .build/Modules Demo/Native/{Sources,CodexReader,Transcript,CindySource,AntigravitySource,DeepSeek,StudioFloor,StudioBook,TaskFocus,Usage}.swift Demo/Tests/SourcesTests.swift -o .build/sources-test
.build/sources-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,StudioProjects}.swift Demo/Tests/StudioProjectsTests.swift -o .build/project-access-test
.build/project-access-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff}.swift Demo/Tests/HandoffTests.swift -o .build/handoff-test
.build/handoff-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,ProfileCatalog}.swift Demo/Tests/ProfileTests.swift -o .build/profile-test
.build/profile-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,CodexDispatch}.swift Demo/Tests/CodexDispatchTests.swift -o .build/codex-dispatch-test
.build/codex-dispatch-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,CodexDispatch,StudioCodexApprovals}.swift Demo/Tests/StudioCodexApprovalsTests.swift -o .build/codex-desktop-approvals-test
.build/codex-desktop-approvals-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,CodexDispatch,AntigravityDispatch}.swift Demo/Tests/AntigravityDispatchTests.swift -o .build/ag-dispatch-test
.build/ag-dispatch-test
swiftc Demo/Native/CodexIndex.swift Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioReplies,CodexReader}.swift Demo/Tests/ReplyTests.swift -o .build/reply-test
.build/reply-test
if [[ "${1:-}" == "--replies" ]]; then
    /usr/bin/python3 -I -B Demo/Tests/ReplyRoundTrip.py Demo/Discussion .build/reply-test
fi
swiftc -module-cache-path .build/Modules Demo/Native/CindyModels.swift Demo/Tests/CindyModelsTests.swift -o .build/cindy-models-test
.build/cindy-models-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/GeminiModels.swift Demo/Tests/GeminiModelsTests.swift -o .build/gemini-models-test
.build/gemini-models-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,DiscussionSource,GeminiModels,CindyModels}.swift Demo/Tests/DiscussionTests.swift -o .build/discussion-test
.build/discussion-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioGuest.swift Demo/Tests/StudioGuestTests.swift -o .build/native-guest-test
.build/native-guest-test
swiftc -module-cache-path .build/Modules Demo/Native/StudioGuest.swift Demo/Tests/StudioGuestDiagnosticsTests.swift -o .build/guest-diagnostics-test
.build/guest-diagnostics-test
swiftc Demo/Native/StudioPython.swift -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,StudioMeetingGate}.swift Demo/Tests/StudioMeetingGateTests.swift -o .build/meeting-gate-test
.build/meeting-gate-test
swiftc -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioLocalSocket}.swift Demo/Tests/StudioLocalSocketTests.swift -o .build/local-socket-test
.build/local-socket-test
swiftc Demo/Native/StudioPython.swift -D COLLABORATION_TEST -module-cache-path .build/Modules Demo/Native/{StudioFloor,StudioBook,StudioHandoff,StudioMeetingGate,StudioLocalSocket,StudioGuest,StudioCindyChannel,StudioCindyResult,StudioCindyGuest,StudioCollaboration,Cooperation,GeminiModels}.swift Demo/Tests/StudioCollaborationTests.swift -o .build/native-collaboration-test
.build/native-collaboration-test
/usr/bin/python3 -B Demo/Tests/CindyAdmission/test_pipe.py
/usr/bin/python3 -B Demo/Tests/CindyAdmission/test_native.py
/usr/bin/python3 -B Demo/Discussion/test_gemini.py
/usr/bin/python3 -B Demo/Discussion/test_discuss.py
/usr/bin/python3 -B Demo/Discussion/test_replies.py
/usr/bin/python3 -B Demo/Discussion/test_handoffs.py
/usr/bin/python3 -B Demo/Discussion/test_handoff_summary.py
/usr/bin/python3 -B Demo/Discussion/test_codex_dispatch.py
/usr/bin/python3 -B Demo/Discussion/test_deepseek_dispatch.py
/usr/bin/python3 -B Demo/Discussion/test_dispatch_approvals.py
/usr/bin/python3 -B Demo/Discussion/test_codex_desktop_relay.py
/usr/bin/python3 -B Demo/Discussion/test_codex_desktop_approvals.py
/usr/bin/python3 -B Demo/Discussion/test_cindy_receipt.py
/usr/bin/python3 -B Demo/CindyBridge/test_dispatch.py
/usr/bin/python3 -B Demo/Discussion/test_setup_project.py
/usr/bin/python3 -B Demo/Discussion/test_connector_session.py
/usr/bin/python3 -B Demo/Discussion/test_preset_cleanup.py
/usr/bin/python3 -B Demo/Discussion/test_project_registry.py
/usr/bin/python3 -B Demo/Discussion/test_collaboration_policy.py
/usr/bin/python3 -B Demo/Discussion/test_collaboration_runtime.py
/usr/bin/python3 -B Demo/Discussion/test_collaboration.py
/usr/bin/python3 -B Demo/Discussion/test_collaboration_client.py
/usr/bin/python3 -B Demo/Discussion/test_collaboration_context.py
/usr/bin/python3 -B Demo/Discussion/test_deepseek_host.py
/usr/bin/python3 -B Demo/Discussion/test_antigravity_host.py
/usr/bin/python3 -B Demo/Discussion/test_antigravity_dispatch.py
/usr/bin/python3 -B Demo/CindyBridge/pack.py --check
swiftc -module-cache-path .build/Modules Demo/Native/AntigravitySource.swift Demo/Tests/AntigravityTests.swift -o .build/ag-test
.build/ag-test
swiftc -module-cache-path .build/Modules Demo/Native/CindySource.swift Demo/Tests/CindyTests.swift -o .build/cindy-test
.build/cindy-test
swiftc Demo/Native/CodexIndex.swift -module-cache-path .build/Modules Demo/Native/{Usage,AgQuota,UsageReport,DeepSeek,CodexUsage,CindyUsage,AntigravitySource,AntigravityUsage}.swift Demo/Tests/UsageTests.swift -o .build/usage-tests
.build/usage-tests
swiftc Demo/Native/CodexIndex.swift -module-cache-path .build/Modules Demo/Native/{Usage,CodexUsage}.swift Demo/Tests/CodexUsageTests.swift -o .build/usage-codex-tests
.build/usage-codex-tests
swiftc -module-cache-path .build/Modules Demo/Native/{Usage,CindyUsage}.swift Demo/Tests/CindyUsageTests.swift -o .build/usage-cindy-tests
.build/usage-cindy-tests
swiftc -module-cache-path .build/Modules Demo/Native/{Usage,AntigravitySource,AntigravityUsage}.swift Demo/Tests/AntigravityUsageTests.swift -o .build/usage-ag-tests
.build/usage-ag-tests
if command -v node >/dev/null; then
    runtime="$HOME/.local/share/neon-dsh/node_modules/node/bin/node"
    if [[ -x "$runtime" ]]; then "$runtime" Demo/Tests/DeepSeekTests.js; else node Demo/Tests/DeepSeekTests.js; fi
    node Demo/Tests/MarkdownTests.js
    node Demo/Tests/DeskStatusTests.js
    node Demo/Tests/DesktopRosterTests.js
    node Demo/Tests/DesktopPetsTests.js
    node Demo/Tests/DesktopOfficeTests.js
    node Demo/CindyBridge/test.js
    node Demo/Tests/CindyAdmission/test_plugin.cjs
    node Demo/Tests/CindyAdmission/test_native_plugin.cjs
    node Demo/CindyBridge/test_background_tasks.js
    /usr/bin/python3 -B Demo/CindyBridge/test_initiator.py
    node Demo/Discussion/Cindy/test.js
    node Demo/Discussion/Cindy/test_opus.js
    /usr/bin/python3 -B Demo/Discussion/Cindy/test_roundtrip.py
    node Demo/Tests/DiscussionUITests.js
    node Demo/Tests/FolderWalkTests.js
    node Demo/Tests/WorkFilesTests.js
    node Demo/Tests/CodexDispatchTests.js
    node Demo/Tests/HandoffSummaryTests.js
    node Demo/Tests/ManualProjectAccessUITests.js
    node Demo/MenuPreview/trigger.test.cjs
    node Demo/Tests/FloorTests.js
    node Demo/Tests/CapacityTests.js
    node Demo/Tests/MotionTests.js
    node Demo/Tests/LeisureTests.js
    node Demo/Tests/BreakPlanTests.js
    node Demo/Tests/FootTrafficTests.js
    node Demo/Tests/TerraceTests.js
    node Demo/Tests/IndoorRotationTests.js
    node Demo/Tests/CompanionCatsTests.js
    node Demo/Tests/DesktopCatAnimationTests.js
    node Demo/Tests/AmbienceTests.js
    node Demo/Tests/LeaderRoomTests.js
    node Demo/Tests/CollectionTests.js
    node Demo/Tests/StaffTests.js
    node Demo/Tests/EnsembleTests.js
    node Demo/Tests/WorkRhythmTests.js
    node Demo/Tests/PastimesTests.js
    node Demo/Tests/StoryActorsTests.js
    node Demo/Tests/StoryGuideTests.js
    node Demo/Tests/StoryCampaignTests.js
    node Demo/Tests/StoryDirectionTests.js
    node Demo/Tests/StoryStageTests.js
    node Demo/Tests/StorySpeechTests.js
fi
if [[ "${1:-}" == "--live" ]]; then
    .build/usage-codex-tests --live
    .build/usage-ag-tests --live
    .build/usage-cindy-tests --live
    .build/ag-test --live
    .build/cindy-test --live
    .build/reader-test --live
    .build/dialogue-test --live
    swiftc -module-cache-path .build/Modules Demo/Native/{CodexIndex,CodexReader,StudioBook}.swift Demo/Tests/LiveReplay.swift -o .build/replay-test
    .build/replay-test
fi
