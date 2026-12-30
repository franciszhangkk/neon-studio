'use strict';
// English edition of the in-app guide.
window.StudioGuideContent={
  "groups": [
    "Get started",
    "Life in the studio",
    "Follow your work",
    "Collaborate",
    "Rooms and daily life",
    "Display and usage",
    "Troubleshooting"
  ],
  "topics": [
    {
      "id": "start",
      "group": "Get started",
      "title": "Start working or explore",
      "summary": "Connect an AI app to follow your work, or visit the garden and play a track before deciding when to start the story.",
      "keywords": "welcome tutorial beginners setup",
      "steps": [
        "Choose “Connect apps” or select “Explore” to visit the garden. You can also dismiss the welcome screen. Exploring requires no AI account, completed work or points.",
        "If you choose to work, the connection panel shows what it detects and what to do next. Close it to see a starter note with options to begin Act 1, keep working or visit the garden. Restore a hidden note from “More → Quick start”.",
        "When you want a break, click “Story” at the top. You may see a one-time reminder after archiving your first new result. You decide when the story starts.",
        "Your garden, default scenery, current layout and display settings are ready. The player starts muted with Slow Train available. The story unlocks special facilities. Earn points from completed tasks to spend on other floors, wishes and furniture.",
        "Use the guide under “More” to look up a feature or practice it."
      ],
      "note": "Work, story progress and practice sessions are independent. The story never sends tasks or approves requests on your behalf. Practice sessions leave your inventory alone.",
      "go": "sources",
      "goLabel": "Check work apps",
      "related": [
        "story",
        "connect",
        "map",
        "delivery"
      ]
    },
    {
      "id": "story",
      "group": "Life in the studio",
      "title": "Play the six story acts",
      "summary": "Open “Story” to follow life upstairs, from your first room to a rooftop barbecue and a group photo at the foot spa. Other floors are available through the shop independently.",
      "keywords": "chapter stars levels rewards wishes journal",
      "steps": [
        "The storybook shows the current act and studio level (Lv. 1–5). You can begin Act 1 right after the welcome screen. Click the bottom-right button or press Return to continue.",
        "Act 1 · No Shop Talk Upstairs. Available immediately. Choose the cat room or the coffee corner. Your first choice and its special decorations are free. The shop offers other regular floors, cats, weather and scenery.",
        "Act 2 · Light Up the Room. Place three small decorations on one floor to activate its effects, or reach 5 deliveries / 50 points. Try out the room effects and receive 30 decorating points.",
        "Act 3 · Who Burned the First Skewer? Unlock the other starter room and log two active days, or reach 10 deliveries / 100 points. Unlock the garden barbecue and paper planes with friends.",
        "Act 4 · A Breeze Across the Water. Unlock the Roof Terrace or Koi Garden and log three active days, or reach 18 deliveries / 180 points. Receive the telescope, daisy pot and mint pinwheel. Discover the first furniture encounter, A Page Written by the Wind, and collect the daisy bookmark.",
        "Act 5 · Player Two on a Rainy Night. Unlock the fourth-floor arcade or add weather or scenery and log five active days, or reach 28 deliveries / 280 points. Receive light rain. If you already own it, you’ll receive Sketch by the Window or 30 points instead.",
        "Act 6 · Badges Off, Everyone Smile! Complete the first five acts and log seven active days, or reach 40 deliveries / 400 points. Unlock the fifth-floor hot spring foot spa and press the shutter to save the final group photo. You can revisit Short Stories upstairs at any time afterward. Claim daily pocket money and log an active day under “Wishes → Journal”. Check “Collection → Achievements” for tiered trophies for daily tokens, long tasks and more."
      ],
      "note": "Special story rewards include the barbecue, telescope, foot spa, daisies and pinwheel. You can buy other floors, furniture, cats, weather and scenery in the shop.",
      "go": "story",
      "goLabel": "Open story",
      "related": [
        "story-save",
        "story-people",
        "furniture",
        "collections"
      ]
    },
    {
      "id": "story-save",
      "group": "Life in the studio",
      "title": "Pause and resume",
      "summary": "You keep every room and item you’ve earned when you stop playing.",
      "keywords": "resume restart save layout",
      "steps": [
        "Click “Close” to pause and get back to work. Choose “Resume story” at the top to resume from the saved scene. You can revisit the previous line during a session. Restarting the app replays the saved scene without duplicating rewards.",
        "Choose “Skip action” to go straight to the current scene. You still see the dialogue, make your own choices and complete each objective. Rooms and furniture arrive after the save is confirmed. Only the first room in Act 1 is free. Buy the other with points.",
        "Returning players keep their inventory and layout. The story adds missing items without requiring another purchase or locking existing features.",
        "If the Act 4 garden encounter asks for your daisy pot and mint pinwheel, put them back in the garden and click “Save layout” before returning to the story. Draft changes don’t count.",
        "If a spot is occupied or furniture is in storage, invite your companion again later. You can also record the arrangement now and send an invitation later from “Breaks”."
      ],
      "note": "Stored activity furniture belongs to you. Place it to make the activity available. Work history and story progress are saved separately.",
      "go": "story",
      "goLabel": "View story progress",
      "related": [
        "story",
        "data",
        "furniture"
      ]
    },
    {
      "id": "story-people",
      "group": "Life in the studio",
      "title": "Story companions and working agents",
      "summary": "Story companions can join you anytime. Working agents give their tasks priority.",
      "keywords": "Che Xiaoman story friends invite",
      "steps": [
        "Che and Xiaoman have their own roles in the story. They don’t require a real task or occupy an agent conversation.",
        "The cast changes with the scene as characters move, talk and rest. Invitations use the regular leisure controls. After an act, you can invite companions back to places you own.",
        "Working agents need to be idle with their deliveries archived and no pending requests. They return to work when a new task arrives. Story actions cannot archive work or grant approvals.",
        "Shared experiences build friendships for story companions. Other agents build connections through regular activities. Paper planes and group photos each have friendship requirements. Repeated clicks on one action won’t speed them up."
      ],
      "note": "Two characters can share a name or appearance. The story never enables cross-platform invitations or sends work messages for you.",
      "go": "breakHub",
      "goLabel": "Find companions",
      "related": [
        "friends",
        "leisure",
        "story"
      ]
    },
    {
      "id": "connect",
      "group": "Get started",
      "title": "Connect your AI apps",
      "summary": "Start with one platform. Once its first character appears, add others as needed.",
      "keywords": "Codex Antigravity DeepSeek Harness Cindy Gemini setup plugin",
      "steps": [
        "Open the connection indicator at the top right and choose “Connections”. Click a platform card for diagnostics or “Add local agent” to add one. Sign in to the corresponding app and start a new project task there.",
        "Codex reads local project conversations. Antigravity reads project tasks from its desktop app. Sign in to Gemini separately in the connection details to use meetings and usage reporting.",
        "Cindy users connecting the standalone app can click “Import Neon Studio plugin” in the connection details, then install and enable the plugin in Cindy. Update it if prompted. The same plugin handles approval alerts and discussions.",
        "DeepSeek users should sign in to the Harness desktop app and check the connection in Neon Studio. To initiate collaboration, open a new main conversation in an enabled project and select the “Neon Studio” preset.",
        "If nobody appears, click “Check again”. Verify that local task monitoring is enabled for that platform and that the task is still running in its original app."
      ],
      "note": "Basic monitoring reads local task records. It needs no advanced connector or per-turn tool calls. The browser demo uses sample data.",
      "go": "sources",
      "goLabel": "Check connections",
      "related": [
        "missing",
        "meeting"
      ]
    },
    {
      "id": "map",
      "group": "Get started",
      "title": "Find your way around",
      "summary": "Each room represents a project, and each working character represents a conversation. Leads patrol the office.",
      "keywords": "rooms desks controls zoom supervisors",
      "steps": [
        "Open “Project rooms” at the top. Click a room sign for its team, decorations and desks. Tasks from different platforms share a room when they use the same folder.",
        "Each main conversation has a lead agent. Recognized assistants also get characters. Routine tool calls don’t add people. A lead watches a platform without running extra tasks.",
        "A seated agent is working. A raised hand means you need to act. A gold “Review” badge marks a result ready to read. Click the character for details or find them under “Team” at the bottom.",
        "Drag to pan. Use the scroll wheel or the + and − buttons to zoom. Double-click empty space to toggle between close-up and overview, or press 0 for the overview. The top bar offers “Split”, “Work” and “Lounge”."
      ],
      "note": "Animations reflect observed activity. Check the task details and original app to confirm completion or approval status.",
      "go": "crew",
      "goLabel": "View Team",
      "related": [
        "requests",
        "rooms",
        "display"
      ]
    },
    {
      "id": "progress",
      "group": "Follow your work",
      "title": "Check progress and read chats",
      "summary": "Click a character to check a task without switching between apps.",
      "keywords": "task progress chats history raw text",
      "steps": [
        "Click a character at a desk or open “Team” and select a project and conversation. The details show visible messages from the current turn and recent actions.",
        "Use “Open original” or “Follow up” to return to the source app. For Antigravity, allow Accessibility access in macOS to open the corresponding main chat. For DeepSeek, select the conversation in Harness.",
        "Switch between formatted and plain text, jump to the first or latest message, or try reading the conversation again if the text hasn’t appeared yet.",
        "Open “Work history” for an agent’s past deliveries. Click a room sign and choose “Project archive” for project materials."
      ],
      "note": "Available text varies by platform. Long conversations may be truncated. Neon Studio doesn’t show private reasoning. Clearing the original app’s history may remove access to older messages.",
      "go": "crew",
      "goLabel": "Open Team",
      "related": [
        "delivery",
        "files"
      ]
    },
    {
      "id": "requests",
      "group": "Follow your work",
      "title": "Answer questions and review requests",
      "summary": "You can handle supported questions and approval requests on the agent card. Other requests open in the originating app.",
      "keywords": "approval questions Codex DeepSeek answers dispatch",
      "steps": [
        "Click a raised hand, “Reply here” in the bottom bar or a pending alert. If several agents need your attention, select one. Desktop and miniature views also offer quick replies through alerts.",
        "Connected Codex main conversations show a question and choices. Choose an option, add text if needed, then click “Send answer”. Answer each question separately.",
        "“Sent” means the agent received your answer for this turn. An old Codex card may remain visible. You don’t need to answer twice. Click “Reload question” if the question didn’t load.",
        "Send answer appears only when Codex is ready to receive a reply for this question. Otherwise, keep your draft or choose Copy and open Codex, then paste and send it there. If you see “Delivery unconfirmed”, check the original chat before resending.",
        "For a Codex or DeepSeek task launched with “Start now”, the agent card may show Allow and Deny for the current turn. Review the entire action first. “Allow for this conversation” grants access only for this conversation.",
        "For tasks started or resumed in Codex itself, try “Connections → Codex → Show launcher”. Finish your task, quit Codex completely and reopen it with the experimental launcher. Once you see “Experimental link ready”, supported approvals for enabled projects appear on the agent card. Pending requests from the previous session stay there.",
        "Handle other requests in the original app. A “Go to … for approval” button means you must submit there. For unsupported text questions, use “Copy and open …”."
      ],
      "note": "Codex only waits for a Studio reply when you ask. Install the project connector, allow manual handoffs and tasks, then tell the main chat “For this question, please receive my answer through Neon Studio.” Replies grant no permissions.",
      "go": "crew",
      "goLabel": "View pending requests",
      "related": [
        "collaboration",
        "connect"
      ]
    },
    {
      "id": "delivery",
      "group": "Follow your work",
      "title": "Review, follow up and archive",
      "summary": "Read the result and decide whether to ask for changes or archive it.",
      "keywords": "results review points follow-up archive",
      "steps": [
        "When work finishes, click the gold “Review” badge above the agent or find the pending delivery in “Team”. The agent waits at their desk.",
        "Review the result, attachments and previews. To request changes, click “Follow up” and enter your instructions in the original conversation.",
        "When you’re satisfied, click “Finish & archive”. This includes all earlier unarchived turns in that conversation. Check the count before confirming.",
        "The “Inbox” at the bottom lets you reopen archived results and ask follow-up questions. Pressing Esc closes the details without archiving anything."
      ],
      "note": "A main task earns 10 points per turn when Neon Studio sees it in progress and confirms its success. You don’t need to archive it to earn points. Assistant tasks, older work, failures and interrupted turns earn no extra points.",
      "go": "mail",
      "goLabel": "Open Inbox",
      "related": [
        "files",
        "away",
        "leisure"
      ]
    },
    {
      "id": "away",
      "group": "Follow your work",
      "title": "Catch up after a break",
      "summary": "See what finished and what needs your attention while you were away.",
      "keywords": "absence notifications demo preview",
      "steps": [
        "When you return, look for “While away” in the bottom bar. It appears when there’s a report to read.",
        "Start with outstanding questions and approvals, then check completed tasks. Click an entry to open the agent or delivery.",
        "Preview supported text, images and video directly. Follow the prompt to open other items in the source app.",
        "To try the feature with sample data, go to “Project rooms → Practice” and choose “See a recap and preview”."
      ],
      "note": "When you quit Neon Studio completely, task monitoring stops. The report may miss events from that period.",
      "go": "briefDemo",
      "goLabel": "Try While away",
      "related": [
        "delivery",
        "missing"
      ]
    },
    {
      "id": "files",
      "group": "Follow your work",
      "title": "Find project files and handoff records",
      "summary": "Find work for one project without digging through separate conversations.",
      "keywords": "documents files receipts pickup",
      "steps": [
        "Click a room sign and choose “Project archive”, or open the archive from the inbox and select a project.",
        "Search by title, agent, filename or summary. Open deliveries and previews, then select reference materials for a handoff. Search covers loaded materials only. Load more to find older deliveries.",
        "Open an agent’s “Work history” to review past results and choose who should take over.",
        "Check handoff receipts in the archive. They show whether a handoff is pending, collected, withdrawn or expired."
      ],
      "note": "The archive organizes deliveries and receipts. Older messages depend on the original service’s history. Keep separate backups of project files.",
      "go": "studios",
      "goLabel": "Open project archive",
      "related": [
        "handoff",
        "delivery"
      ]
    },
    {
      "id": "meeting",
      "group": "Collaborate",
      "stage": "Advanced collaboration",
      "title": "Meet in the conference room",
      "summary": "When a decision involves trade-offs or you need another pair of eyes, ask colleagues to review the lead agent’s work.",
      "keywords": "meeting meetings review discussion team lead assistant",
      "when": "Get a second opinion or see how the lead agent and assistants divide the work.",
      "outcome": "Who is working on what, the suggestions they make and the lead agent’s decision.",
      "scenario": {
        "title": "Compare two event plans",
        "text": "The lead has drafted two event plans. Ask colleagues to compare preparation costs and likely outcomes. The lead chooses a plan. If someone else should turn it into a checklist, use a handoff."
      },
      "flow": [
        {
          "label": "Pose a question",
          "description": "The lead outlines a plan and asks about one decision."
        },
        {
          "label": "Hear the team",
          "description": "Read shared comments about the trade-offs."
        },
        {
          "label": "Choose a plan",
          "description": "The lead uses the feedback, shares a conclusion and continues the task."
        }
      ],
      "modes": [
        {
          "title": "Assistant collaboration",
          "description": "The conference room shows assistants already assigned by the original app working with the lead. Automatic invitations can stay off."
        },
        {
          "title": "Cross-platform review",
          "description": "When you ask for a Neon Studio review, the lead can invite other AI services within the project settings."
        }
      ],
      "steps": [
        "Click “More → Meetings” or the room on the map. If meetings are underway, choose the project and lead agent.",
        "Open “Activity” for attendees, shared messages and conclusions. Click an assistant to check progress. For cross-platform reviews, follow the question, replies and final decision.",
        "Try the meeting preview to watch a simulated discussion. It sends no questions to AI services.",
        "Choose your project and platforms in “Auto-invites”. Open the main chat in the original app. Once Neon Studio detects it, ask for a review on your next turn."
      ],
      "note": "A meeting gives the lead feedback. The lead keeps the task. To transfer responsibility for the next step, use a handoff.",
      "go": "meetings",
      "goLabel": "Open Meetings",
      "related": [
        "collaboration",
        "handoff",
        "meeting-rules"
      ]
    },
    {
      "id": "collaboration",
      "group": "Collaborate",
      "stage": "Advanced collaboration",
      "title": "Enable cross-platform reviews",
      "summary": "Ask for a Neon Studio review in the main chat. Only authorized projects and platforms can participate.",
      "keywords": "enable project cross-platform collaboration",
      "when": "Ask one AI to consult another before making a significant decision.",
      "outcome": "Follow reviews and decisions in the conference room. Everyday chats need no check-in with Neon Studio.",
      "flow": [
        {
          "label": "Select a project",
          "description": "Enable only the folders you choose."
        },
        {
          "label": "Choose reviewers",
          "description": "Check connections and choose participating platforms."
        },
        {
          "label": "Start a new chat",
          "description": "Ask for a Neon Studio review in the original app."
        }
      ],
      "steps": [
        "Go to “More → Meetings → Auto-invites” and install the connector for your project. If already installed, click “Configure”.",
        "Choose at least two available platforms, then click “Save & enable”. Use “Connections” to sign in or install a plugin if needed.",
        "Keep Neon Studio running. Reload project tools in the original app or open a new main chat. For DeepSeek, select the “霓虹工作室” preset.",
        "Once Neon Studio detects the main chat, ask on the next turn “Please use Neon Studio to review the trade-offs between these two plans.” Project permissions and review conditions determine who can join.",
        "Read the shared discussion and decisions in “Activity”. Turn on “Ask before every meeting” to check each topic before it goes out."
      ],
      "note": "Real reviews send a redacted topic and shared remarks to the invited service and consume quota on that account. Automatic invitations and manual handoffs have separate permissions. Authorize manual handoffs and task assignment from the project archive. An agent visible in the office may still need setup before joining a meeting.",
      "go": "invites",
      "goLabel": "View auto-invites",
      "related": [
        "meeting",
        "meeting-rules",
        "models",
        "connect"
      ]
    },
    {
      "id": "meeting-rules",
      "group": "Collaborate",
      "title": "Set meeting frequency and invitations",
      "summary": "Once you request a review, project settings determine who may participate and when to invite them.",
      "keywords": "frequency settings strategy pause reviewers",
      "steps": [
        "Open “Meetings → Auto-invites” and click “Configure” beside a project. Selected platforms can invite each other. Assistants and guests cannot send further invitations.",
        "Under “Frequency”, select Minimal, Balanced or Frequent. Choose “Adjust conditions” to fine-tune the rules.",
        "A means work independently. B means draft a plan, then ask one reviewer. C covers important, complex tasks and invites up to two reviewers in sequence. Actual participation depends on availability.",
        "Enable “Ask before every meeting” to review each topic first. Click “Disable for project” to stop reviews for this project."
      ],
      "note": "Turning off project collaboration leaves monitoring active. Manage manual handoff and dispatch permissions separately in Project archive.",
      "go": "invites",
      "goLabel": "Adjust invitations",
      "related": [
        "meeting",
        "collaboration",
        "models"
      ]
    },
    {
      "id": "models",
      "group": "Collaborate",
      "title": "Choose review models",
      "summary": "Model changes apply to the next meeting.",
      "keywords": "Gemini Cindy routing reasoning",
      "steps": [
        "Open “Meetings → Meeting models” to check each platform’s current model and availability.",
        "For Gemini, first sign in under “Connections”, then choose an available review model.",
        "For Cindy, search models, filter by provider, adjust supported reasoning levels or follow the prompts to choose smart routing in Cindy.",
        "Start a new discussion to use the changes. Meetings already underway keep their original settings."
      ],
      "note": "These settings apply to discussions. The original app controls the model for the main task.",
      "go": "meetingModels",
      "goLabel": "Choose a meeting model",
      "related": [
        "connect",
        "usage"
      ]
    },
    {
      "id": "handoff",
      "group": "Collaborate",
      "stage": "Advanced collaboration",
      "title": "Hand work to another agent",
      "summary": "Send selected materials and next steps to another conversation so you don’t have to explain the project again.",
      "keywords": "handoff hand off transfer assign dispatch start revoke summary",
      "when": "Pass an agreed plan to someone who can carry it out, or share reference material alone.",
      "outcome": "The recipient gets the text and instructions you select. Check the project archive to see whether the handoff was collected or work began.",
      "scenario": {
        "title": "Turn a plan into a checklist",
        "text": "Once the lead chooses an event plan, send the decision with “Turn this into a checklist with owners and deadlines. Keep the approved budget.” The next agent can get straight to work."
      },
      "flow": [
        {
          "label": "Select materials",
          "description": "Choose text from a delivery or archive and remove unrelated details."
        },
        {
          "label": "Write next steps",
          "description": "State the goal, success criteria and constraints."
        },
        {
          "label": "Choose a recipient",
          "description": "Select an idle or new chat and decide when to start."
        }
      ],
      "modes": [
        {
          "title": "Start now",
          "description": "Once the recipient is ready and you confirm, work continues in an existing or new conversation. This uses the receiving account’s quota."
        },
        {
          "title": "Leave on desk",
          "description": "Prepare a handoff without starting work. Paste the pickup instructions into the target main chat within 24 hours."
        }
      ],
      "steps": [
        "Click “Hand off” on an active lead’s card, or open “Project archive” from a room sign. Click “Hand off” on a delivery or select multiple items.",
        "On first use, click “Allow handoffs and tasks” on the handoff page or in the archive. Verify the project in the native dialog before granting permission. Your draft stays in place. Granting access neither sends the task nor enables automatic invitations.",
        "Review “Materials” and remove irrelevant text. To summarize goals, progress and constraints, choose “Summarize in source chat”. The confirmation dialog shows the current instructions and all selected text. The source platform receives them and summarizes them alongside the context visible in the original chat, using that account’s quota. Review the summary before replacing or appending text. If you edit the materials again, regenerate the summary or retain the new text. Saved summaries are available from the archive.",
        "In “Next step”, write the requirements, acceptance criteria and constraints. Leave this blank to share reference material without assigning a new task.",
        "Click the recipient card and choose a different main conversation in this project or a new conversation. If the recipient is busy, leave the handoff for later or choose a new chat. Pending pickup means work hasn’t been confirmed.",
        "To begin immediately, click “Start now” or “Create & start”. Check the project, recipient and task, then confirm. The project needs manual handoff and assignment permission, and the platform must be ready. For Antigravity, follow the Accessibility prompts and select Request Review in the original app.",
        "For a saved handoff, click “Copy pickup instructions” and paste them into the selected main chat or a new main chat in this project. If the connector is unavailable, copy the handoff text into the original app.",
        "Check the archive receipt. “Pending” means the recipient hasn’t collected the materials. “Picked up” means the materials reached them. Automatic dispatch reports startup progress separately. You can withdraw pending handoffs.",
        "To revoke access, click “Revoke access” on the handoff page or in the archive and confirm. This leaves running tasks and automatic invitation settings unchanged."
      ],
      "note": "Only selected text goes to the recipient. The full conversation and attachments don’t transfer automatically. The source task keeps running, and handoff materials cannot authorize an operation.",
      "go": "studios",
      "goLabel": "Open project archive",
      "related": [
        "meeting",
        "files",
        "collaboration"
      ]
    },
    {
      "id": "shop",
      "group": "Rooms and daily life",
      "title": "Shop with points",
      "summary": "Each successful main task turn observed by Neon Studio earns 10 points. The story unlocks special facilities. Spend points on other floors, weather and decorations.",
      "keywords": "decorations cost points buy",
      "steps": [
        "Click “Shop” at the bottom and open “Floors → RF Garden”.",
        "Select “Planters” and preview an item in the scene for free.",
        "Buy it when you’re happy with its placement. If you’re short on points, use what you own or carry on with the story. You don’t need to send AI tasks just to advance.",
        "Furniture, cat beds and floors have different prices and purposes. Add them at your own pace."
      ],
      "note": "The demo provides 10 practice points. Your real points and furniture stay unchanged.",
      "go": "shop",
      "goLabel": "Preview shop items",
      "related": [
        "delivery",
        "rooms",
        "furniture"
      ]
    },
    {
      "id": "rooms",
      "group": "Rooms and daily life",
      "title": "Manage project desks and expand",
      "summary": "New projects appear automatically. When a project fills up, extra agents can use shared desks.",
      "keywords": "workspace desks seating expansion",
      "steps": [
        "Open “Project rooms” to see persistent work areas and current projects. Click a room sign to manage the number of active areas, decorations and lights.",
        "Each project starts with four dedicated desks. Additional agents use shared desks for free. Working agents automatically return when a dedicated desk opens up.",
        "To keep more dedicated desks, use the unlock control. Check the project, limit and point cost before confirming. You can also reach desk settings from the shop.",
        "Projects keep their decorations and unlocked desks even when they leave the map. The office expands temporarily for extra active areas. New tasks can appear without a purchase."
      ],
      "note": "Points are an in-app currency. Adding projects or conversations costs nothing. Check the confirmation screen for individual prices.",
      "go": "studios",
      "goLabel": "Manage project rooms",
      "related": [
        "delivery",
        "furniture"
      ]
    },
    {
      "id": "leisure",
      "group": "Rooms and daily life",
      "title": "Plan time off",
      "summary": "Take a coffee break, play games, soak your feet or wander around the garden.",
      "keywords": "breaks activities floors leisure",
      "steps": [
        "Choose “Lounge” or “Split” at the top. Take the elevator to the garden, Foot Spa, Arcade, café or cat room. Locked facilities show how to unlock them.",
        "Click “Breaks” in the leisure area for available companions, activities and automatic break settings. Each agent has preferences. You can also choose an activity manually.",
        "Invite Che and Xiaoman at any time. Working agents need to be idle with their deliveries archived. A new task calls them back to work.",
        "To see all five floors, open “More → Five floors”. Exit the replay at the bottom right to return to live activity."
      ],
      "note": "Leisure activities and animations never run AI tasks or approve requests for you.",
      "go": "breakHub",
      "goLabel": "Plan time off",
      "related": [
        "friends",
        "pets",
        "furniture"
      ]
    },
    {
      "id": "furniture",
      "group": "Rooms and daily life",
      "title": "Arrange furniture",
      "summary": "Arrange each floor so people can sit down and move around.",
      "keywords": "rotate layout placement paths",
      "steps": [
        "Click “Decorate” in the leisure area, choose a floor and select furniture you own. The “Shop” also lists facilities and decorations.",
        "On the rooftop and in the cat room, café, Arcade and Foot Spa, select any piece and click “Rotate” or press R to rotate it 90° clockwise. Use the arrow keys to fine-tune its position.",
        "Walking paths start hidden. Red warnings indicate overlapping pieces or blocked paths. Click “Paths” to see where people can walk.",
        "Click “Save layout”. Agents and cats adjust to the new orientation after any current interaction finishes.",
        "Each floor saves separately. Save or undo your changes before switching floors. Closing the editor discards unsaved changes."
      ],
      "note": "The guide shortcut opens the editor. Use the shop to buy items and the editor to save placements.",
      "go": "freeOpen",
      "goLabel": "Arrange a floor",
      "related": [
        "rooms",
        "leisure"
      ]
    },
    {
      "id": "pets",
      "group": "Rooms and daily life",
      "title": "Cat diaries and the koi collection",
      "summary": "Completed work adds new stories to your cat’s diary and brings new residents and collectibles to the garden.",
      "keywords": "pets cats koi diary cindy feeding",
      "steps": [
        "Unlock cat and koi facilities through the story or the “Shop”, then visit the leisure area to interact.",
        "Once you have a cat bed, open “Shop → Collections → Cats” to unlock more cats. There are ten, including Pidan the tabby, Xuegao the gray Maine Coon and cindy, a wide-eyed black cat. The roof and work area can each host three cats. Bring one back before swapping when full.",
        "Rename your first cat, read its diary and replay unlocked scenes. Stories accumulate on days with qualifying deliveries.",
        "In the garden, change the scenery, feed the fish, browse the koi collection and interact with fish you’ve unlocked.",
        "Check “Team → View hobbies” to see what your colleagues like, then visit their favorite spots."
      ],
      "note": "Cat diaries and koi collections count delivery days independently of the main story. The story doesn’t wait for these milestones. Repeated clicks on the same day don’t add days. A diary companion doesn’t count as a cat purchased for your collection.",
      "go": "lounge",
      "goLabel": "Explore leisure activities",
      "related": [
        "leisure",
        "collections"
      ]
    },
    {
      "id": "friends",
      "group": "Rooms and daily life",
      "title": "Friendships and shared activities",
      "summary": "Colleagues who work together can spend their breaks together too.",
      "keywords": "friends outings paper plane dance",
      "steps": [
        "Open “More → Friends” or “Team → Friends and activities” to view friendships and available activities.",
        "Invite an available pair from the after-work schedule. Time together unlocks activities such as paper planes and group photos.",
        "Check on leads under “More → Leads”. When they’re free, arrange visits or outings, or click a record to invite someone to dance.",
        "New tasks and pending requests take priority. Busy colleagues may need to wait before joining."
      ],
      "note": "Characters can share the same look. Check the name and conversation when choosing someone.",
      "go": "social",
      "goLabel": "View friendships",
      "related": [
        "leisure",
        "collections"
      ]
    },
    {
      "id": "collections",
      "group": "Rooms and daily life",
      "title": "Collect photos and change the view",
      "summary": "Keep a record of small milestones, change the view and choose a track for the workday.",
      "keywords": "photos music volume weather scenery day night albums tracks previews Neon Night Shift Pixel Holiday",
      "steps": [
        "Open “More → Collection” for collectibles and the instant photo album. Group photos from breaks go here. Practice photos stay separate.",
        "Day and night follow your Mac’s clock. The weather starts clear. Buy light rain or falling snow in “Shop → Collections → Weather” and switch between weather options you own.",
        "Change the backdrop in “Shop → Collections → Views”. Your rooftop, workplace, lounge and Pixel City update together. Furniture stays in place. Changes during a demo affect only the demo floors.",
        "Click the music note at the top right to browse 10 instrumental loops on two albums. Slow Train is yours from the start. You can preview locked tracks for 12 seconds. Once you own all 5 tracks on Neon Night Shift, Vol. 1, you can use points to buy the 5 tracks on Pixel Holiday, Vol. 2. Drag the slider to adjust volume. Music starts off each time you open the app."
      ],
      "go": "cabinet",
      "goLabel": "Open Collection",
      "related": [
        "pets",
        "friends",
        "display"
      ]
    },
    {
      "id": "display",
      "group": "Display and usage",
      "title": "Display modes and language",
      "summary": "Choose a desktop view or change the app language from the Mac menu bar. Language changes take effect when you quit and reopen Neon Studio.",
      "keywords": "language languages English Chinese switch change system settings window desktop pixel city mini studio pin minimize",
      "steps": [
        "Open the Language menu in the Mac menu bar. Choose English, Simplified Chinese or Match System. With Match System, Neon Studio uses Simplified Chinese if Chinese is your first preferred language and English otherwise. Quit with ⌘Q and reopen the app when you’re ready.",
        "Use “More → View mode” in the Mac app or “View” in the menu bar to switch between Window, Pixel City and Mini Studio.",
        "Mini Studio and Pixel City sit on the desktop. Other apps can cover them. They hide when you switch to another app’s full-screen space and reappear on the desktop. The independent desktop cat can stay visible for alerts.",
        "Adjust Mini Studio’s orientation, size and position in the display menu. After using “Adjust position”, lock it in place. You can also snap it to an edge or reset its position.",
        "Click an agent alert for a quick view. Opening the full studio hides desktop windows and the cat. Hide or minimize it to bring them back. The menu bar icon reopens the full studio.",
        "The pin controls whether the full window stays on top. Close it, press ⌘W or click “↙ Desktop” to hide it. ⌘Q quits the app and stops monitoring."
      ],
      "note": "Display modes require the Mac app. Enable Reduce Motion in macOS to tone down animations.",
      "go": "settings",
      "goLabel": "View character settings",
      "related": [
        "desktop-pet",
        "appearance",
        "requests"
      ]
    },
    {
      "id": "desktop-pet",
      "group": "Display and usage",
      "title": "Meet your desktop cat",
      "summary": "A little cat keeps you company at the edge of the screen and brings you updates.",
      "keywords": "desktop cat pet pets notifications meow mute full screen",
      "steps": [
        "Everyone gets a free default cat, including returning users. Right-click it or open “View → Desktop cat” to choose from unlocked cats.",
        "The cat can stay above other apps, even in full screen. Drag it to set its roaming area. It walks, runs and rests nearby, and stops when you move the pointer close.",
        "Right-click and choose Cat Size to set a size from 75% to 200%. Your choice is saved.",
        "Choose Play with Cat to offer a fish, bat a yarn ball, catch a butterfly, stretch or nap. Click the head, back, paws or tail for different reactions. Double-click to open the studio.",
        "Right-click to mute or hide the cat. A hidden cat stays silent. Bring it back with “View → Desktop cat → Show desktop cat”.",
        "New approvals and completed tasks trigger a soft meow and a bubble. The cat groups consecutive updates and skips old alerts on startup. Click a bubble to open the relevant item. Approvals come first.",
        "The cat hides while the full studio is open and returns when you go back to the desktop. The app remembers your cat, position, visibility and sound settings across restarts. You can still play with the cat, tap the window and toss paper balls inside Mini Studio."
      ],
      "note": "The cat never approves requests or accepts results on your behalf. Your default companion costs no points. A cat bed unlocks rooftop activities and growth.",
      "related": [
        "display",
        "pets",
        "requests"
      ]
    },
    {
      "id": "appearance",
      "group": "Display and usage",
      "title": "Customize characters and task bubbles",
      "summary": "Customize the cast and reduce motion or on-screen text to suit your workflow.",
      "keywords": "animation character task bubble privacy",
      "steps": [
        "Open settings on the right of the map and choose “Appearance and motion”. Switch everyone to chibi style or adjust how quickly they enter and leave.",
        "Open the animation gallery to see characters from each platform idle, walk, work, raise a hand and pass work along.",
        "“Show task topics” controls task bubbles while agents work. Turn them off before sharing your screen if you want to hide task topics.",
        "An agent keeps their identity and appearance when work continues in the same conversation. Different agents may share a look."
      ],
      "note": "Task bubbles summarize topics that others may still see. Turning them off stops Neon Studio from reading task text for those bubbles.",
      "go": "settings",
      "goLabel": "Edit appearance",
      "related": [
        "display",
        "data"
      ]
    },
    {
      "id": "usage",
      "group": "Display and usage",
      "title": "Check usage, balances and points",
      "summary": "Check AI account usage separately from the points you earn in Neon Studio.",
      "keywords": "tokens quota cost points billing",
      "steps": [
        "Click “Usage” at the bottom for daily totals and platform details. Change the date, check an agent’s usage or refresh the data.",
        "Lead and agent details also link directly to the relevant platform’s usage.",
        "Balances and quotas show the latest observation time. Switching to a past date still shows the latest balance.",
        "Coins at the top right represent studio points for decorating and collecting. They’re separate from model tokens and account balances."
      ],
      "note": "A dash or missing record means data is unavailable. It doesn’t imply zero usage. Check the provider for current quotas and billing.",
      "go": "usage",
      "goLabel": "Check usage and balances",
      "related": [
        "models",
        "delivery"
      ]
    },
    {
      "id": "missing",
      "group": "Troubleshooting",
      "title": "Missing agents or unexpected status",
      "summary": "Check whether you’re viewing live activity, then check the connection and the original task.",
      "keywords": "missing disconnected status replay",
      "steps": [
        "Look for “Exit replay” at the bottom right. If it appears, return to live activity. Browser demos cannot read local tasks.",
        "Open “Connections” and inspect diagnostics for the relevant platform. Confirm you’re signed in and monitoring is enabled, then click “Check again”.",
        "Start a new project task in the original app. Keep Neon Studio open and wait a few seconds. A studio with no active tasks stays on standby.",
        "Check “Team” and “Project rooms” if you can’t find an agent on the map. Extra agents may be at shared desks, and assistants may be in the conference room.",
        "Check whether the original app finished or interrupted the task, archived it or cleared its history. Status updates may lag. Only confirmed successes earn points."
      ],
      "note": "Very short tasks, rapid follow-ups and work done while Neon Studio was closed can go unrecorded. Avoid sending duplicate tasks just to refresh the status.",
      "go": "sources",
      "goLabel": "Open diagnostics",
      "related": [
        "connect",
        "map",
        "delivery"
      ]
    },
    {
      "id": "meeting-help",
      "group": "Troubleshooting",
      "title": "Missing meetings or handoffs",
      "summary": "Check task monitoring, meeting eligibility and handoff receipts separately.",
      "keywords": "missing meetings startup receipts neon_studio per-turn permission AGENTS.md",
      "steps": [
        "Tell the lead “Please use Neon Studio for a review.” In “Meetings → Auto-invites”, check the project is enabled and participating platforms are ready.",
        "If a chat still calls Neon Studio every turn, reload the tools or start a new main chat in the original app. Update older Cindy plugins in Local Connections. Neon Studio updates recognized DeepSeek presets automatically. If it reports a conflict, check your customizations. Once Neon Studio detects the chat, you can request a review on the next turn.",
        "After a review request, the lead works independently if the grade is A, no reviewers are available or you ask for independent work.",
        "After dispatch or handoff, check the receipt in “Project archive”. If startup is unconfirmed, check the destination app first. Use the pickup command shown for pending handoffs."
      ],
      "note": "A folder animation alone cannot confirm that work has started. Verify the receipt and the original app’s status.",
      "go": "invites",
      "goLabel": "Check invitations",
      "related": [
        "handoff",
        "models",
        "meeting-rules"
      ]
    },
    {
      "id": "data",
      "group": "Troubleshooting",
      "title": "Where your data lives",
      "summary": "Local progress, original chat text and shared discussions live in different places.",
      "keywords": "storage local privacy backup",
      "steps": [
        "Neon Studio stores points, agent IDs, appearances, archive flags and decorations locally in ~/Library/Application Support/NeonStudio/.",
        "Project folders identify rooms. Folders with the same name stay separate. Moving or renaming a folder may create a new project.",
        "Neon Studio reads available chat text from the original platform when you open a conversation. The studio save isn’t a full chat backup. Clearing the source history may remove access.",
        "Reviews share redacted topics and discussion messages. Handoffs use your selected task and reference materials.",
        "On launch, Neon Studio removes verified legacy AGENTS rules and preserves your edits. Quitting removes project connector registrations. Reopening restores authorized registrations. Reload tools in existing chats or start a new main chat."
      ],
      "note": "Switching display modes, closing details and leaving a replay preserve your real points and decorations.",
      "related": [
        "appearance",
        "meeting-rules",
        "files"
      ]
    }
  ]
};
