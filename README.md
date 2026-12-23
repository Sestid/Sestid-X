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

网页可读性和媒体授权因站点而异。对不适合直接引用的图表，优先做原创图解。

### 正文和图片分开提取

常规解析失败、只返回少量文字或丢失大量段落时，程序会尝试直接读取已取得页面的正文区域，并提取图片、懒加载图、背景图和视频链接。总面板的「项目文件」可打开纯文本和图片链接。完整原文在 `work/article.txt`，图片网址在 `work/image-links.txt`，素材编号、图注和视频网址在 `work/media-candidates.json`。

只取得公开片段时，文件单独存入 `work/partial/`，可用 `media` 查看和取材，确认全文后才进入编稿。只有验证提示、没有文章内容时无法从该响应取得正文和配图。导入完整的同页 HTML 时会核对网页的原始链接。经核对的纯文本中可以用 `![图注](https://example.org/image.jpg)` 保留配图，链接会与朗读文本分开。

如果无法下载图片，但有可使用的本地网页截图，可以在正文恢复前先导入。示例中的四个数字分别为左上角横坐标、纵坐标、宽、高，单位为原图像素。只会保存裁剪后的新素材，不改动截图。请核对授权并避开头像、评论及其他个人信息。

```sh
node src/cli.ts media --job orbit-01
node src/cli.ts media --job orbit-01 --assets M90 --file screenshot.png --crop 40,120,900,600
```

### 微信文章遇到验证时

发原链接即可。程序检查同一任务保存的网页和本次请求后下载的 HTML，未匹配时直读原文。若直读失败，还会查找本机已核验的同页存档。首次访问受限且没有副本时，Codex 在浏览器权限允许的情况下使用本机 Chrome。登录、验证或付费访问由有权访问的用户处理。

若浏览器不允许自动操作，看到完整正文后按 **⌘S**，选「网页，只有 HTML」，以任意文件名存入 Mac 的「下载」目录。无需复制正文。等待期间会自动匹配，超时后告诉 Codex「已保存」即可续做。也可以直接将同页文件放到 `projects/<任务名>/wechat-article.html`。

- `node src/cli.ts wechat-wait --job 任务名 --seconds 180` 仅在本机限时检查文件。匹配成功进入 `needs_agent`，由当前 Codex 会话核实内容并继续制作。
- `node src/cli.ts resume --job 任务名` 在缺少来源时重新匹配并尝试直读，不覆盖已有来源。历史副本有可能早于作者的修订，请留意 `work/source.json` 的 `recoveredFrom`、抓取或保存时间。

程序只在下载目录顶层筛选本任务创建后修改的 HTML，检查文件头后再解析符合网址特征的候选。会核对网页原文标识、标题、公众号及正文，保留图片和视频候选。不会读取浏览器登录信息，也不会上传网页。下载的 HTML 归你保管，任务目录只为已核验来源增加本机校验记录。

## 项目总面板

在 Mac 上双击 `Dashboard.command` 可扫描本机项目、启动中文编辑器并打开总面板。保留终端窗口，结束编辑后按 Ctrl+C 停止此次启动的服务。只需浏览时可运行 `npm run dashboard`，再打开 `projects/index.html`，无需服务器。

在左侧按名称、编号或音色搜索，点击项目即可查看已有成果。可切换历史版本、播放横竖屏视频、放大封面、查看发布文案和试听音频。选中当前版本后，点「编辑视频」打开工作稿。历史修订保持只读。

### 中文视频编辑器

也可在项目根目录运行 `npm run editor`，打开 [本机编辑器](http://127.0.0.1:3698/)。服务只监听本机。仅打开可信工程，预览会运行该工程自己的 React 组件。

- 左上项目列表支持按名称或编号搜索。当前项目置顶，方向键选择，回车打开，Esc 收起。选分镜或拖动播放头定位，空格播放或暂停，左右方向键逐帧检查。
- 底部时间轴按工程显示视频、文章素材、字幕、旁白、配乐、音效和品牌片尾。点击轨道定位并查看对应属性，悬停片段查看时间范围。可缩放至 16 倍，点「适应」查看全片，拖动上沿调整高度，收起时只显示视频轨。
- 轨道左侧可切换字幕、当前镜头的文章素材和各轨声音。开关会影响预览和导出，支持撤销和保存。时间轴暂不支持拖动片段改时长或顺序。浏览器无法解码波形时仍保留片段位置。
- 右侧可改镜头标题、辅助文字、字幕重点词、已有文章素材的显示和裁剪、主题色、图解位置、配乐与音量。口播原文只读，修改镜头标题不会重配旁白。早期工程仅显示其支持的字段。
- 横竖屏和六张封面分别调整。「保存」或 ⌘S 写入当前项目的 `work/project/src/Root.tsx`，与原 Remotion Studio 共用。离开前请保存。撤销和重做记录仅在当前页面有效。若其他窗口已改动源码，先保留自己的修改内容，再刷新核对。
- 「导出当前」为已有正式修订的项目生成单项样片，存入项目的 `proofs` 子目录。「按平台设置导出完整版本」根据原平台设置创建正式修订，复用未变化的输出。刷新总面板查看全部结果。两种操作都会先保存全部画幅的修改。
- 导出面板显示准备、渲染、检查三个阶段和已用时间。百分比对应当前视频，文件计数只包含需要重新渲染的项目。收起面板可继续预览，点击右上角进度重新打开。完成后可直接下载文件。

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
