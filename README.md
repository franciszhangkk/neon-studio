<p align="center"><img src="文档/icon.png" width="80" alt="Neon Studio"></p>
<h1 align="center">Neon Studio</h1>
<p align="center"><strong>A pixel office for your AI coding agents.</strong></p>
<p align="center"><b>English</b> · <a href="README.zh-CN.md">简体中文</a></p>
<p align="center"><a href="https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Universal.dmg"><img src="文档/download-mac-en.svg" width="216" alt="Download for Mac"></a></p>
<p align="center">macOS 14+ · Apple silicon and Intel<br><sub>English and Simplified Chinese · Follows your Mac’s language setting</sub></p>

![Three teams at work. Open the away report, review a delivery and archive it at the agent’s desk.](文档/studio-en.gif)

I kept missing approval requests while switching between coding agents. So I gave each conversation a desk. Now I can see who needs an answer, who’s still working and what shipped while I was getting coffee.

Neon Studio reads local activity from **Codex, Antigravity, DeepSeek Harness (DSH) and Cindy**. Chats in the same project share a room. A desktop cat lets you know when a task needs you.

[Quick start](#quick-start) · [User guide](文档/guide-en.md) · [Build from source](#build-from-source) · [Report a bug](https://github.com/franciszhangkk/neon-studio/issues/new?template=bug.md)

## Quick start

1. Download the [Mac app](https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Universal.dmg), open the DMG and drag **Neon Studio** (霓虹工作室) to Applications. The standalone release includes Python. Version 1.8.12 is ad hoc signed and has not been notarized by Apple. See the [release notes and checksums](https://github.com/franciszhangkk/neon-studio/releases/latest).
2. Start a task in a supported client. Open **Connections** (本机连接) to check its status. No accounts set up yet? Try **Demo** (操作演示) to explore with sample data.
3. Click a raised hand to see what’s blocking a task. Open a finished result at the desk, ask a follow-up or click **Finish & archive** (完成并归档) to save it in **Inbox** (收件箱).

**Switch languages.** Choose English or 简体中文 in the **Language / 语言** menu. Quit and reopen the app when you’re ready.

**Using Cindy?** On a Mac with Apple silicon and Cindy 0.1.200 or later, download the [full plugin](https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Full-macos-arm64.cindy) and import the `.cindy` file in Cindy. You can also search for **霓虹工作室** in the Cindy plugin store. The plugin includes Python. Quit the standalone app before opening the plugin.

## Bring a second agent into the room

- **Meetings.** Ask another agent to review a plan. The lead decides which suggestions to use. Set the participants and confirmation rules per project.
- **Handoffs.** Send a next step and selected text to another chat or platform. The original task keeps running unless you stop it. The recipient gets only the material you choose.
- **While you were away.** Catch up on pending approvals, questions and deliveries. Check daily usage where the connected client provides it.

## What happens after work?

A completed main task earns 10 points. Spend them on a desk lamp, more seats or a rooftop koi pond. Collect achievements for long tasks and token usage, or just let the cat keep you company. The story is optional.

<p align="center"><img src="文档/lounge-en.jpg" width="49%" alt="The team on a rooftop break above the office"> <img src="文档/cabinet-en.jpg" width="49%" alt="A collection of keepsakes earned at work"></p>

The demo and screenshots use sample data. You can explore the studio without sending a task to an AI service.

## Data and permissions

Neon Studio reads local client records to show task progress, conversation details and usage. Support varies by client. Monitoring, automatic invitations and manual handoffs have separate controls. Installing a connector may write configuration files in the project.

Review the destination and selected text before sharing. Meetings, summaries and dispatch can send context to another service and use your account quota. Bring your own clients and accounts.

## Build from source

Use a Mac with Xcode Command Line Tools, Swift, Node.js and a working `/usr/bin/python3`. The development setup uses Swift 6.4, Node.js 22 and Python 3.9.

```sh
# Explore both languages with sample data, without connecting any real accounts
zsh Demo/Tests/build-language-preview.command
open .build/LanguagePreview.app
```

For the full development app, quit any running copy first. This build uses the current Mac architecture, local Python and an ad hoc signature. It can access your existing studio data. Choose **Language / 语言** in the menu bar and reopen the app to change languages.

```sh
zsh Demo/build.command --candidate
open .build/StudioCandidate.app
```

Run `zsh Demo/test.command` for the default tests, including local sockets. See [localization notes](Demo/Localization/README.md) for language checks.

| Area | Source |
| --- | --- |
| Mac windows, task readers and storage | [Swift host](Demo/Native/) |
| Pixel art, animations and interaction | [WebKit interface](Demo/Web/) |
| Meetings, dispatch and handoffs | [Connectors](Demo/Discussion/) |
| Cindy and packaged Python | [Bridge](Demo/CindyBridge/) · [Full plugin](Demo/CindyFull/) |
| UI and integration tests | [Tests](Demo/Tests/) |

## Feedback

Which part of your workflow still makes you switch windows? [Suggest an improvement](https://github.com/franciszhangkk/neon-studio/issues/new?template=idea.md) or [report a bug](https://github.com/franciszhangkk/neon-studio/issues/new?template=bug.md). Please remove private chat text, paths and tokens. If Neon Studio makes your day easier, a **Star** helps others find it.

## License

Original code is available under the [MIT License](LICENSE). Artwork, sound and branding have separate terms. See [assets and third-party notices](ASSETS.md).
