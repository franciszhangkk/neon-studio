# 霓虹工作室 · Cindy

在搭载 Apple 芯片的 Mac 上[下载完整插件](https://github.com/franciszhangkk/neon-studio/releases/latest/download/NeonStudio-Full-macos-arm64.cindy)，然后将 `.cindy` 文件导入 Cindy。需要 macOS 14 或更高版本和 Cindy 0.1.200 或更高版本。正式包已内置 Python。也可以在 Cindy 插件商店搜索「霓虹工作室」。使用前请退出独立版。

此目录包含完整插件的启动器、宿主适配、测试，以及和 Mac 独立版共用的 Python 打包工具。开发构建的安装包仅供本地验证。[GitHub Releases](https://github.com/franciszhangkk/neon-studio/releases/latest) 提供完整插件、Mac 独立版及两份安装包的 SHA-256 校验值。

独立版连接 Cindy 时使用的桥接组件在相邻的 `CindyBridge` 目录中。它只负责连接已有的独立版，不包含完整应用。
