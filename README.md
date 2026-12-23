# Sestid X

**把一篇中英文文章做成能继续剪辑的中文口播视频。** 在 Codex 中粘贴链接或文案，选题、口播、分镜、字幕、配音、动效和封面都保留在本机工程里。适用于 Apple Silicon Mac。

[下载 Mac 安装包](https://github.com/Sestid/Sestid-X/archive/refs/heads/main.zip) · [本地配音与音色库](docs/07-local-narration.md) · [配乐与混音](docs/08-sound.md) · [创作 Skill](.agents/skills/sestidx/SKILL.md)

## 首次安装

1. 准备一台 Apple Silicon Mac 和可用的 Codex。首次安装需要联网，建议预留 15 GB 可用空间。将下载的 ZIP 完整解压到长期使用的可写目录，保留隐藏的 `.agents`。
2. 双击 **Install.command**。如果系统阻止打开，请先核对下载来源和脚本内容，再从该目录的终端执行 `bash Install.command`。也可以在 Codex 中打开该目录，输入「帮我安装并初始化 Sestid X」。
3. 安装器会查找 Node.js 24+、FFmpeg、ffprobe 及 Python 3.12。工具缺失时使用 [Homebrew](https://brew.sh/) 补齐。未安装 Homebrew 时先征求确认，可能需要在终端完成系统授权。随后安装锁定的依赖、[渲染浏览器](https://www.remotion.dev/docs/cli/browser/ensure)、Qwen3-TTS 1.7B 的预设和克隆模型及强制对齐模型，生成示例素材并自检。
4. 在 Codex 中打开解压后的**项目根目录**，新建对话并发文章链接。`AGENTS.md` 和项目内的 `sestidx` 技能会引导工作，不需要将技能复制到全局目录。不要只复制 SKILL.md。

首次下载可能较久。模型分文件校验，遇到中断可重跑。安装只在项目内创建 Python 虚拟环境，Homebrew 工具属于系统共享依赖。没有签名的独立应用，也不会修改登录脚本或全局 Codex 配置。

### 用样片验收

在 Codex 输入「生成 15 秒小行星样片」，或从项目根目录运行下列命令。样片使用随附脚本，可脱离文章网站测试。

```bash
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
bash Install.command --check
npm run pilot
npm run studio -- --job pilot
```

在终端显示的本地地址选择 Portrait 或 Landscape，改标题后保存并重新打开。在另一个终端执行 `node src/cli.ts export --job pilot --target changed`，然后用 `node src/cli.ts inspect --job pilot` 检查。样片和创作任务的入口均在 `projects/<任务名>/index.md`。

## 开始创作

> 把这篇英文文章改写成 60 秒中文口播，开头先抛出一个问题。用 Dylan 配音，配乐自动匹配，保留出处供核查。
> https://claude.com/resources/articles/skills-explained

Codex 会话负责理解文章、核实来源和制作分镜。单独运行 CLI 的 `start` 停在 `needs_agent` 表示等待策划稿。用 `resume` 继续，`export` 用于重导已保存的工程。脚本不代发社交平台。

| 产物 | 默认内容 |
| --- | --- |
| 成片 | 1080 × 1920 和 1920 × 1080，30 fps，带重点字幕与独立片尾 |
| 封面 | 9:16、3:4、16:9，各两版 |
| 文案 | 抖音、快手、视频号、B 站、小红书的标题、简介与标签 |
| 可编辑工程 | `projects/<任务名>/work/project`，每次导出另存修订 |
| 制作记录 | 来源、观点、开场备选、口播稿、字幕、配音分轨、分镜与检查报告 |

网页可读性和媒体授权因站点而异。微信直抓失败时，在具备浏览器操作权限的 Codex 中尝试读取本机 Chrome 可见正文。登录、验证码或付费墙需由有权访问的用户处理。也可粘贴正文。对不适合直接引用的图表，优先做原创图解。

## 项目总面板

在 Mac 上双击 `Dashboard.command` 可扫描本机项目并打开总面板。也可以运行 `npm run dashboard`，再打开 `projects/index.html`。无需启动服务器。

在左侧按名称、编号或音色搜索，点击项目即可查看已有成果。可切换历史版本、播放横竖屏视频、放大封面、查看发布文案和试听音频。面板只供浏览，编辑仍使用原项目的 Remotion Studio。

命令行新建或导出后，刷新已打开的网页即可看到更新。手动增删或移动文件后，请重新双击启动器扫描。面板包含本机项目资料，请勿公开分享。

## 换成自己的频道

一个项目使用同一套核心代码。私人配置和素材留在本机，详见[维护与按需同步](docs/maintenance.md)。

默认使用 Sestid X 演示配置。复制 `examples/profile.json` 到 `.local/profile.json`，修改频道名、主题色、署名、实际读音与结束语。新任务读取这份配置。建议重开 Studio 前保存已有修改，检查长标题和署名是否溢出。

- 默认模式使用 `"media":"standard"`。替换 `templates/remotion/public/brand/logo.png` 及 `end-9x16.mp4`、`end-16x9.mp4`。两段片尾需同帧数、30 fps、带音轨，分辨率分别为 1080 × 1920、1920 × 1080。安装器仅在目录缺失时生成默认两秒片尾。
- `assets/sound/index.html` 可离线试听。安装时本地生成 30 段简易循环配乐、60 个动作音效、10 个环境音和 5 个提示音。可导入授权音乐。
- 默认使用 Qwen 预设 Uncle_Fu，支持九种预设和本地授权音色库。公开包没有作者的录音、私人音色或专属品牌媒体。

- 使用独立素材库时先将完整品牌目录和声音库分别放进 `.local/media/brand/` 和 `.local/media/sound/`，再在个人配置中设置 `"media":"personal"`。可选的 `personalVoice` 填已登记的音色 ID。仅在明确选择本人音色时传入 `--voice personal`。

## 维护与排查

| 情况 | 操作 |
| --- | --- |
| 只想轻量试听 | `bash Install.command --lite` 跳过模型，需可用的 macOS Tingting 或已配置的本机音色。系统语音只用于个人本机试听。 |
| 大权重下载较慢 | `SESTIDX_MIRROR=modelscope bash Install.command` 切换大文件来源，仍校验固定摘要。其余小文件仍需访问 Hugging Face。 |
| 渲染启动失败 | 检查本机可监听回环端口、有足够磁盘空间、可访问浏览器下载站，再重跑安装器。 |
| 更新版本 | 备份 `.local/media`、`.local/voices`、`.local/profile.json`、`assets/sound`、品牌目录和 `projects`。Git 安装可在干净工作树执行 `git pull --ff-only` 后重跑安装器。ZIP 安装请解压到新目录，迁移个人数据后重新安装，避免直接搬移 Python 虚拟环境。 |
| 开发验证 | 安装后执行 `npm run check`、`npm test`。测试默认配置时使用没有私人配置的独立目录。 |

## 隐私与许可

完整工作流需要 Codex 会话。网页请求、会话处理以及依赖下载会使用网络。本地 Qwen 推理和 Remotion 渲染使用你的 Mac。可选 Azure Speech 需另设 `SPEECH_REGION`、`SPEECH_KEY`，先用 `node src/cli.ts dub --job 任务名` 预估，仅在明确同意发送台词及费用后启用云端合成。不要把密钥、参考录音、私有文章或生成目录提交到 Git。

原创源码和程序生成的示例素材按 [MIT](LICENSE) 提供。第三方依赖与模型适用各自条款，使用前请查阅 [Remotion 许可](https://www.remotion.dev/docs/license)、[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 和所用权重的模型卡。仅使用本人或已获授权的声音。发布前请核对原文、配图、商标、音乐和录音使用权，复听专有名词、字幕和片尾，并按平台要求标识合成内容。
