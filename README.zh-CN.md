<p align="center"><img src="文档/icon.png" width="80" alt="霓虹工作室图标"></p>
<h1 align="center">霓虹工作室 · Neon Studio</h1>
<p align="center"><strong>让你的 AI 助手在同一间像素办公室里上班。</strong></p>
<p align="center"><a href="README.md">English</a> · <b>简体中文</b></p>
<p align="center"><a href="https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Universal.dmg"><img src="文档/download-mac.svg" width="204" alt="下载 Mac 版"></a></p>
<p align="center">macOS 14+ · 支持 Apple 芯片和 Intel<br><sub>支持简体中文和英文，默认跟随系统语言。</sub></p>

![实机演示（模拟数据）· 三组 AI 并行工作，查看离开汇报并签收交付](文档/studio.gif)

同时开着几个 AI 任务，离开电脑喝杯咖啡，回来先看哪里？打开霓虹工作室，右边的「离开期间」会列出谁在等你确认、谁已经交付。点进工位，就能接着看那段对话。

[安装与上手](#安装与上手) · [图文使用指南](文档/霓虹工作室%20·%20使用指南.md) · [从源码运行](#从源码运行) · [素材与授权](ASSETS.zh-CN.md)

## 安装与上手

| 你使用的版本 | 安装方法 |
| --- | --- |
| Mac 独立版 | 点击上方按钮下载最新版 `NeonStudio-Universal.dmg`，打开后把「霓虹工作室」（Neon Studio）拖入「应用程序」。可在 [Releases](https://github.com/franciszhangkk/neon-studio/releases/latest) 查看校验文件和签名说明。 |
| Cindy 完整版 | 在 Apple 芯片 Mac 上[下载完整插件](https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Full-macos-arm64.cindy)，将 `.cindy` 文件导入 Cindy 0.1.200 或更新版本。也可以在 **Cindy 插件商店** 搜索「霓虹工作室」。 |

两个版本任选其一，切换前请先退出正在运行的版本。两个正式包均已内置 Python。若系统阻止打开，请先核对下载来源、校验值及该版本的签名说明。

**切换语言。** 在菜单栏的「Language / 语言」里选择简体中文或 English，退出并重新打开工作室后生效。

1. **先逛一圈。** 首次打开可以直接进入庭院。想先看看交付和会议怎样运作，可以在使用指南里试用模拟场景。
2. **连接一个工作应用。** 从连接页选择 Codex、Antigravity、Cindy 或 DeepSeek。按提示在相应客户端登录，打开一个项目，发起一项任务。
3. **点亮工位。** 点击对应员工看进度，在收件箱查看交付。需要另一位助手参与时，再为项目设置协作权限。

桌面猫会在有任务等你处理时提醒你。使用多个 Agent 时，可以在会议室邀请同事复核方案，也可以从项目档案室把选中的文字和下一步要求交给另一个对话。交接后，原任务会继续运行，除非你手动停止。

## 一间办公室，两种节奏

| 工作时 | 休息时 |
| --- | --- |
| 按项目查看工位、对话和交付，找出需要你回复的任务。 | 到屋顶庭院看锦鲤、养猫，或给办公室换一场雨。 |
| 邀请其他助手讨论方案，把选定的上下文交给下一位接手。 | 用任务积累的积分添置家具，解锁新楼层，收集拍立得。 |
| 查看各平台能提供的用量记录，离开后回来读汇报。 | 想专心工作时，可以收起生活故事，只留下桌面伙伴。 |

<p align="center"><img src="文档/garden.jpg" width="49%" alt="月色下的休息区与锦鲤池"> <img src="文档/coffee.jpg" width="49%" alt="两位像素员工在咖啡桌前休息"></p>

截图使用模拟数据，界面以实际版本为准。生活故事可选，使用工作功能无需先完成剧情。

## 数据和权限

工作室从本机客户端读取可用的项目、会话、任务状态和用量记录。不同平台支持的功能有所差异。查看本地进度、授权项目协作和把内容发送给其他助手是不同操作。

启用协作前请核对项目目录、参与平台和可发送的内容。连接器可能写入项目配置。实际派工、讨论和交接可能将任务或上下文发给所选服务，并消耗相应账号的额度。工作室不提供第三方账号或额度。请勿在公开 Issue 中粘贴原始会话、密钥或带有私人路径的日志。

## 从源码运行

只想看中英文界面，可以先运行离线预览。顶部可直接切换语言和模拟场景，不读取真实对话或工作室存档。

```sh
zsh Demo/Tests/build-language-preview.command
open .build/LanguagePreview.app
```

完整开发版默认跟随系统语言。也可以从菜单栏的 **Language / 语言** 选择 English 或简体中文，下次启动时生效。

在 Mac 上准备 Xcode 命令行工具、Swift、Node.js 和可用的 `/usr/bin/python3`。当前开发验证环境使用 Swift 6.4、Node.js 22 和 Python 3.9。进入仓库根目录执行以下命令。

```sh
zsh Demo/build.command --candidate
open .build/StudioCandidate.app
```

这是当前机器架构的开发构建，使用临时签名和本机 Python。构建会从源码生成独立版连接 Cindy 所需的桥接组件。它与商店里的完整插件用途不同。开发版可能访问现有本地工作记录，试用前请退出正在运行的工作室。

```sh
# 默认回归测试，包含本机套接字通信
zsh Demo/test.command

# 修改应用内指南后，同步生成图文手册
node scripts/export-user-guide.cjs
```

| 目录 | 内容 |
| --- | --- |
| [Demo/Native](Demo/Native/) | Swift 窗口、本地数据读取、存档和任务管理 |
| [Demo/Web](Demo/Web/) | WebKit 界面、场景、动画与交互 |
| [Demo/Discussion](Demo/Discussion/) | 连接器、讨论、派工与交接 |
| [Demo/CindyBridge](Demo/CindyBridge/) 和 [Demo/CindyFull](Demo/CindyFull/) | 独立版桥接组件、完整插件源码和 Python 打包工具 |
| [Demo/Tests](Demo/Tests/) | 原生逻辑、前端行为与集成测试 |

## 反馈

你平时会同时开哪几个 Agent？用下来有哪里不顺手，欢迎[提建议](https://github.com/franciszhangkk/neon-studio/issues/new?template=idea.md)或[报 Bug](https://github.com/franciszhangkk/neon-studio/issues/new?template=bug.md)。如果觉得有用，也欢迎点个 **Star** ⭐

## 授权

原创代码使用 [MIT 许可证](LICENSE)。原创美术、音效和品牌单独保留权利。复用或分发前请阅读[素材范围及第三方声明](ASSETS.zh-CN.md)。
