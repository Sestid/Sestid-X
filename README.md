<h1 align="center"><img src="docs/readme/banner.svg" alt="Sestid X" width="100%"></h1>

<p align="center"><strong>在 Codex、Claude Code 或 Cursor 里发一篇文章，生成可继续编辑的中文口播视频。</strong></p>
<p align="center">中英文文章 · 本地配音 · 动态图解 · 可编辑的 Remotion 工程</p>

<p align="center">
  <a href="https://sestid.github.io/Sestid-X/"><strong>在线体验</strong></a>　·　
  <a href="https://github.com/Sestid/Sestid-X/releases/download/v2.0.0-rc.1/sestidx-2.0.0-rc.1.zip"><strong>下载独立 Skill · 2.0 RC1</strong></a>　·　
  <a href="#快速开始">快速开始</a>　·　
  <a href="#常见问题">常见问题</a>
</p>

打开[在线编辑器](https://sestid.github.io/Sestid-X/)直接进入赵州桥时间轴，点击左上角项目名切换案例。也可以[直接打开星舰回收时间轴](https://sestid.github.io/Sestid-X/?job=starship)。

1. 拖动播放头查看分镜，点击素材轨上的缩略图，调整图注、裁剪和焦点。在「画面」中切换字幕或修改重点色。
2. 点击旁白、配乐、音效或片尾的扬声器单独静音。在「声音」中换曲、调整音量和旁白期间的配乐音量。
3. 打开 **文案与文件 → 发布文案**，切换抖音、快手、视频号、B 站和小红书。每个平台提供推荐标题、两条备选标题、正文和话题。B 站章节按剪辑示例的时间轴生成。
4. 切换横屏、竖屏或六种封面。改动按案例和画幅保存在当前浏览器。点 **导出** 渲染当前 MP4 或 JPG，也可打包下载两条视频、六张封面和五个平台的文案。建议使用支持视频编码的桌面版 Chrome。
5. 在右侧 **原片与版本** 切换公开样片和历史版本。单项导出只展示本次生成的画幅。点 **恢复到剪辑** 可将当时的全部设置恢复为草稿。草稿和导出记录保存在当前浏览器，清理站点数据前请先下载。
6. 在 **项目文件** 下载字幕、分镜、时间轴、媒体素材和五平台文案，或按横竖屏试听正文混音、人声、配乐和音效。**下载工程** 打包所选版本，剪辑侧栏的 **下载当前草稿工程** 包含最新修改。解压后用 Node 24 在工程目录执行 `npm ci && npm run studio`。

四个定制案例使用本地工程的完整旁白、分镜、字幕、品牌片尾和原版封面。星舰原片只有 Dylan 旁白和片尾原声，可在「声音」里自行开启配乐和音效。两条入门样片提供练习用分轨。**下载原片** 获取公开成片。文章生成、私有项目管理和音色克隆请使用 Mac 版。

## 个人定制案例

同一个频道，四种讲法。下面四条竖屏作品都用到了 Sestid X 的铜橙色标识、重点字幕和专属片尾。前三条由作者的本地克隆音色讲述，最后一条用 Dylan 配音。

<table>
<tr>
<td width="25%" valign="top">
<a href="docs/readme/showcase/bridge.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/showcase/bridge-still.webp">
<img src="docs/readme/showcase/bridge-preview.webp" width="100%" alt="赵州桥的水为什么流早了？桥拱水流与旁白的时间差">
</picture></a>
<br><strong>赵州桥的水为什么流早了？</strong>
<p><sub>AI 演示复盘 · 01:00</sub></p>
<a href="docs/readme/showcase/bridge.mp4">▶ 看成片</a> · <a href="https://www.waytoagi.com/kb/columns/6-token-1-gpt-6-3-astra">图文来源</a>
</td>
<td width="25%" valign="top">
<a href="docs/readme/showcase/biosphere.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/showcase/biosphere-still.webp">
<img src="docs/readme/showcase/biosphere-preview.webp" width="100%" alt="生物圈 2 号的氧气去哪了？玻璃温室里的雨林和土壤">
</picture></a>
<br><strong>生物圈 2 号的氧气去哪了？</strong>
<p><sub>科学悬疑 · 00:51</sub></p>
<a href="docs/readme/showcase/biosphere.mp4">▶ 看成片</a> · <a href="https://www.toutiao.com/w/1885165047223296/">选题来源</a>
</td>
<td width="25%" valign="top">
<a href="docs/readme/showcase/skills.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/showcase/skills-still.webp">
<img src="docs/readme/showcase/skills-preview.webp" width="100%" alt="用 Claude 写周报，将写作步骤和周报范例放进技能文件夹">
</picture></a>
<br><strong>用 Claude 写周报</strong>
<p><sub>英文转中文 · 01:03</sub></p>
<a href="docs/readme/showcase/skills.mp4">▶ 看成片</a> · <a href="https://claude.com/resources/articles/skills-explained">英文原文</a>
</td>
<td width="25%" valign="top">
<a href="docs/readme/showcase/starship.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/showcase/starship-still.webp">
<img src="docs/readme/showcase/starship-preview.webp" width="100%" alt="星舰双回收，能省多少钱？助推器和飞船依次返回发射塔">
</picture></a>
<br><strong>星舰双回收，能省多少钱？</strong>
<p><sub>航天成本拆解 · 01:02</sub></p>
<a href="docs/readme/showcase/starship.mp4">▶ 看成片</a> · <a href="https://mp.weixin.qq.com/s/ei0MtW8N1L2rfD_Y7TSckA">图文来源</a>
</td>
</tr>
</table>

**打开声音，留意这几个镜头**

- **赵州桥 · 00:05 和 00:40**　对照两次放水。第一次旁白刚说「水只从中间的大洞流过」，两侧的小孔已经在出水。第二次，画面等水位升高才让小孔分洪。
- **生物圈 2 号 · 00:19**　镜头从玻璃房切到土层，再转向混凝土墙。跟着两条线索，分清谁消耗了氧气，碳又去了哪里。
- **Claude 周报 · 00:12**　把英文文章里的概念放进每周都要做的工作。哪些要求只说这一次，哪些步骤值得存成技能？
- **星舰 · 00:30**　看每公斤成本的对比动画，再听后面的追问。火箭能飞几次、需要检修多久，都会影响降本目标能否兑现。

这些作品展示了[频道定制](#换成自己的频道)后的效果。点击动图打开带声音的完整竖屏 MP4。展示版为 720 × 1280，保留原片音轨。安装器提供独立的演示素材，个人音色库和品牌源文件不随附。

## 可复现的入门样片

<table>
<tr>
<td width="50%" valign="top">
<a href="docs/readme/orbit-wide.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/orbit-still.webp">
<img src="docs/readme/orbit-preview.webp" width="100%" alt="给小行星掐表，探测器撞击后轨道周期发生变化">
</picture></a>
<br><strong>给小行星掐表</strong>　<sub>15 秒 · Uncle_Fu</sub>
<p>怎样给远处的小行星计时？用四个镜头，从探测器撞击讲到望远镜记录的亮度变化。</p>
<a href="docs/readme/orbit-wide.mp4">▶ 横屏</a> · <a href="docs/readme/orbit-tall.mp4">▶ 竖屏</a> · <a href="examples/pilot.json">查看分镜</a>
</td>
<td width="50%" valign="top">
<a href="docs/readme/frames-wide.mp4"><picture>
<source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/frames-still.webp">
<img src="docs/readme/frames-preview.webp" width="100%" alt="十五秒有多少帧，动态图表展示每秒 30 帧与 60 帧的区别">
</picture></a>
<br><strong>十五秒有多少帧？</strong>　<sub>26 秒 · Serena</sub>
<p>把小行星动画放进第二镜。用动态图表解释为什么画面从 450 帧变成 900 帧，时长依然是 15 秒。</p>
<a href="docs/readme/frames-wide.mp4">▶ 横屏</a> · <a href="examples/frames-request.json">查看原稿</a> · <a href="examples/frames-plan.json">查看分镜</a>
</td>
</tr>
</table>

这两条样片使用本地 Qwen3-TTS 预设音色和安装器生成的演示素材。点击预览图或画幅链接打开完整 MP4，无法直接播放时下载后用 QuickTime 打开。想在自己的 Mac 上试做，可以从[小行星样片](#快速开始)开始，或[复现帧率案例](#复现案例与进阶操作)。

## 快速开始

**适用环境**　Apple Silicon Mac · 可执行本地命令的 Agent · 首次安装需联网，建议预留 15 GB。

**[下载独立 Skill ZIP](https://github.com/Sestid/Sestid-X/releases/download/v2.0.0-rc.1/sestidx-2.0.0-rc.1.zip)**　·　[SHA-256 校验文件](https://github.com/Sestid/Sestid-X/releases/download/v2.0.0-rc.1/sestidx-2.0.0-rc.1.zip.sha256)　·　[2.0 RC1 预发布说明](https://github.com/Sestid/Sestid-X/releases/tag/v2.0.0-rc.1)

首次使用推荐安装独立 Skill。已有 Sestid X 工程和个人音色库的用户可直接[复用源码版](#复用源码版)，继续使用原目录里的配置和项目。

### 1. 安装本地引擎

将上面的 ZIP 和校验文件放入「下载」文件夹，保留原文件名。在 macOS 终端运行下列命令。若浏览器已自动解压，请从废纸篓恢复原 ZIP 或重新下载并保留压缩包。

```bash
cd "$HOME/Downloads" &&
shasum -a 256 -c sestidx-2.0.0-rc.1.zip.sha256 &&
mkdir -p "$HOME/Tools" &&
mkdir "$HOME/Tools/Sestid-X-2.0.0-rc.1" &&
unzip -q sestidx-2.0.0-rc.1.zip -d "$HOME/Tools/Sestid-X-2.0.0-rc.1" &&
cd "$HOME/Tools/Sestid-X-2.0.0-rc.1/sestidx" &&
bash scripts/engine.sh install --standard &&
bash scripts/engine.sh doctor --standard
```

校验通过会显示 `OK`。版本目录已存在时，命令会停下以保护已有文件。若上次已解压，进入该目录下的 `sestidx`，重跑最后两条命令即可。标准版含九种预设音色和字幕对齐，需要克隆本人音色时将两处 `--standard` 换为 `--full`。已有逐句 WAV 的用户可选 `--lite`。

### 2. 接入你的 Agent

在同一终端选择一条安装命令，然后新开会话。每条命令都可单独复制执行。想同时接入三者，运行 `bash "$HOME/Tools/Sestid-X-2.0.0-rc.1/sestidx/scripts/engine.sh" skill install --user` 即可。

| Agent | 安装到当前用户 | 在新会话中试用 |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/skills/) | `bash scripts/engine.sh skill install --user --agent codex` | 输入 `$sestidx 制作 15 秒小行星样片` |
| [Claude Code](https://code.claude.com/docs/en/skills) | `bash scripts/engine.sh skill install --user --agent claude` | 输入 `/sestidx 制作 15 秒小行星样片` |
| [Cursor](https://cursor.com/docs/context/skills) | `bash scripts/engine.sh skill install --user --agent cursor` | 打开 Agent 模式，输入「使用 sestidx 制作 15 秒小行星样片」 |

用 `bash scripts/engine.sh skill status --user` 查看连接状态。Codex 和 Cursor 共用 `~/.agents/skills/sestidx`，Claude Code 使用 `~/.claude/skills/sestidx`。只在特定项目使用时，将 `--user` 换成 `--project "/项目绝对路径"`，再用 Agent 打开该目录。

如果会话里没有出现技能，先检查入口是否显示 `linked`。若宿主限制目录链接或跨目录访问，直接打开 `~/.local/share/sestidx`，让 Agent「读取 `.agents/skills/sestidx/SKILL.md`，按其中的流程制作样片」。RC1 已验证 Codex 识别，Claude Code 和 Cursor 已验证入口命令，完整会话创作仍待实测。

### 3. 制作与编辑

样片自带脚本和分镜。试做成功后，在上表的会话中把「制作 15 秒小行星样片」换成下面的要求，并附上链接或正文。

> 把这篇文章做成约 60 秒的中文口播，用 Dylan 配音，自动搭配音乐和音效。输出横竖屏视频、封面和五平台文案。

默认成片和过程文件保存在 `~/.local/share/sestidx/projects/`。在访达按 `⌘⇧G`，输入 `~/.local/share/sestidx`，双击 `Dashboard.command` 打开时间轴编辑器。没有可编辑工程时会显示项目库。编辑期间保留终端窗口，用完按 `Ctrl+C` 停止服务。

[查看配置、升级和卸载步骤](docs/agent-skill.md) · [本地配音与克隆](docs/07-local-narration.md)

### 复用源码版

已有工作区请在原项目根目录执行 `bash Install.command --check`。首次从源码运行可[下载完整源码 ZIP](https://github.com/Sestid/Sestid-X/archive/refs/heads/main.zip)，保留隐藏的 `.agents` 文件夹，解压后双击 `Install.command`。

在原项目目录中，Codex 和 Cursor 可直接使用[项目 Skill](.agents/skills/sestidx/SKILL.md)。Claude Code 用户在项目根目录执行 `npm run sestidx -- skill install --agent claude`。新开会话后使用上表的试用指令，作品保存在当前工程的 `projects/`，双击根目录的 `Dashboard.command` 查看。

<details>
<summary>安装器会下载什么？如何自检？</summary>

如果系统阻止打开，先核对下载来源和脚本内容，再在项目根目录执行 `bash Install.command`。安装器查找 Node.js 24+、FFmpeg、ffprobe 和 Python 3.12，通过 [Homebrew](https://brew.sh/) 补齐缺失工具。首次安装 Homebrew 可能需要在终端确认。

安装器还会准备锁定的依赖、[渲染浏览器](https://www.remotion.dev/docs/cli/browser/ensure)、Qwen3-TTS 1.7B 预设和克隆模型、强制对齐模型及演示素材。模型分文件校验，下载中断可以重跑。Python 虚拟环境放在项目内，Homebrew 工具由系统共享。安装器不会修改登录脚本或 Codex 全局配置。

```bash
export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"
bash Install.command --check
npm run pilot
```

</details>

## 用文章生成视频

在项目对话里直接贴公开链接、文章全文或定稿。希望控制时长、风格、平台或用图方式时，把要求和内容放在同一条消息里。

**英文文章 → 中文解读**

> 把这篇英文文章做成约 60 秒的中文口播。开头先说一个读者会遇到的问题，再举一个例子。用 Dylan 配音，自动匹配配乐和音效，保留来源方便核对。
>
> https://claude.com/resources/articles/skills-explained

**一段文案 → 动态图解**

> 做一条 B 站横屏视频，用 Serena 配音和未来电子配乐。开头问「画面翻倍，视频也会变长吗？」第二镜插入仓库里的小行星样片 `docs/readme/orbit-wide.mp4`，再用柱状图对比两种帧率。
>
> 同样是 15 秒动画，每秒 30 帧共有 450 帧，每秒 60 帧共有 900 帧。

**已有定稿 → 保留原话**

> 请按逐字稿制作，保留我的措辞。给数字和专有名词加字幕重点色，只使用我提供的授权素材。先让我看分镜和配音，再导出竖屏版。

在这条指令后粘贴定稿即可。如果文章遇到验证，见[微信文章与网页素材](#微信文章与网页素材)。

### 从原文到交付

| 阶段 | Sestid X 会做什么 | 你可以检查什么 |
| --- | --- | --- |
| 读取 | 分别提取正文、配图、视频链接，记录出处 | 引文是否完整，原图能否使用 |
| 写稿 | 改写模式下比较不同开场，安排悬念、解读、观点总结和品牌收尾 | 第一口气能否说清看点，数字有没有依据 |
| 配音 | 按语义断句，本地合成旁白，按实际发音对齐字幕 | [同稿试听九种音色](docs/07-local-narration.md)，核对人名、停顿和重音 |
| 分镜 | 将观点画成图解，按镜头插入授权图片或视频，匹配配乐和动作音效 | 素材是否出现得太早，配乐是否盖住人声 |
| 交付 | 按目标平台渲染视频与封面，整理标题、简介和标签 | 在总面板切换比例、对照历史版本，再自行发布 |

默认面向抖音、快手、视频号、B 站和小红书。全平台任务输出 **1080 × 1920 和 1920 × 1080 两版 30 fps 视频**，以及 **9∶16、3∶4、16∶9 各两张封面**。只选一个平台时，按该平台设置交付。

## 编辑与导出

### 01　在编辑器里浏览成片与发布资料

双击 `Dashboard.command` 打开[本地编辑器](http://127.0.0.1:3698/)，点击左上角项目名切换工程。点击右侧 **原片与版本** 进入[项目库](http://127.0.0.1:3698/?view=results)。按 `/` 搜索名称、编号或音色，也可筛选视频、试听和其他资料。切换横竖屏后，**下载成片** 会跟随所选画幅。点击封面可放大查看、用方向键切图或下载原图。

右侧可按平台复制文案、查阅口播稿、试听音频分轨或打开项目文件。版本菜单可回看历史成片，历史版本只读。切回当前版本后点击 **编辑此项目** 或 **返回剪辑**。点击左上角 **返回编辑器** 可回到正在编辑的工作稿，保留本页未保存修改与播放位置。独立的 `projects/index.html` 仍可离线查看。

[![总面板中的小行星样片、封面和抖音发布文案](docs/readme/dashboard.webp)](docs/readme/dashboard.webp)

### 在本地编辑器发布到 GitHub Pages

在 Git 源码仓库双击 `Dashboard.command`，点顶部 **发布到线上**。首次使用请先配置 GitHub 的 `origin`、Git 推送凭据与 Actions 权限，并将该仓库的 Pages 发布来源设为 GitHub Actions。独立 Skill 安装目录和在线体验页不执行推送。

1. 从列表选择项目。新作品点 **检查并发布**，已有作品点 **更新已发布项目**，公开链接保持不变。如果修改过工程，请先保存并导出完整版本。
2. 核对目标仓库、导出版本、文件清单与大小。确认有权单独公开这些素材后勾选授权，点击确认。编辑器会检查文件、运行测试、提交至 `main`、推送并跟踪 Pages 部署。可以收起弹窗，请保持服务运行。
3. 点 **取消发布** 并确认可从在线编辑器下架作品。本地工程、Git 历史、README 中的原有案例和已下载副本仍会保留。两条内置入门样片独立维护。

**公开前请检查画面和声音。** 访客能单独获取成片、封面、成品旁白、配乐、音效、Logo、片尾、引用素材、字幕和发布文案。线上预览、重新导出和 Studio 工程共用本次导出的动画代码，包括自定义组件、分镜布局和字幕样式。发布前会列出随工程公开的源码模块。请只发布你核对过且有权公开的代码和素材。动画依赖缺失、引用未收录资源或无法编译时，发布会停止。音色库、克隆参考录音、原始文章和个人配置不会随工程上传。自动检查无法识别画面、声音或源码里所有个人信息。

### 02　对着画面调整分镜和声音

例如打开「十五秒有多少帧？」，选 **横屏 → 第 04 镜**，把播放头拖到第 12 秒。右侧「分镜」可改镜头标题与重点词，「画面」可调主题色和图解位置，「声音」可切换配乐、调音量，也可设置旁白响起时配乐降低多少。

[![编辑器中第 04 镜的帧率对比图、声音设置和七轨时间轴](docs/readme/editor.webp)](docs/readme/editor.webp)

- **查同步**　时间轴按工程显示视频、文章素材、字幕、旁白、配乐、音效和品牌片尾。用空格播放或暂停，左右方向键逐帧检查。可放大到 16 倍，点「适应」回看全片。
- **对照文案**　点右侧 **文案与文件**，在时间轴旁查看当前版本的口播稿、发布文案或音频分轨。点 **返回属性** 继续调画面和声音。
- **试混音**　用轨道左侧的开关单独静音，或切换字幕、当前镜头素材的显隐。试听调整会影响导出。按 `⌘Z` 撤销，按 `⇧⌘Z` 重做。
- **保存修改**　横屏、竖屏及封面分别调整。按 `⌘S` 保存到 `work/project/src/Root.tsx`，重新打开可继续编辑。撤销记录仅在当前页面有效。与 Remotion Studio 同时打开时，先保存当前窗口再切换。
- **删除项目**　展开左上角项目列表，悬停在项目上，点击右侧垃圾桶。核对项目名和路径后确认，整个 `projects/<项目编号>/` 文件夹会移到 Mac 废纸篓，包含素材、成片和历史版本。清空前可在访达中放回原处，再刷新编辑器。
- **改台词**　编辑器中的口播原文只读，改标题不会重配音。需要改稿、重配旁白或调整镜头时长时，在 Agent 会话中指定任务名和镜头。时间轴支持定位，暂不支持拖动片段重排。

### 03　先看样片，再出完整版本

<table>
<tr><td width="50%" valign="top"><img src="docs/readme/choices.webp" width="100%" alt="导出作品窗口，可选当前画幅或完整版本"></td>
<td width="50%" valign="top"><img src="docs/readme/export.webp" width="100%" alt="横屏样片导出完成，可直接下载"></td></tr>
</table>

| 选择 | 适合什么时候用 | 保存位置 |
| --- | --- | --- |
| **导出当前** | 已有正式版本，只想检查当前视频或一张封面 | `proofs/`，不替换正式版本 |
| **导出完整版本** | 已经定稿，需要更新成片、封面和平台文案 | `revisions/`，复用未变化的输出 |

两种方式都会先保存所有画幅。导出时可收起进度窗口继续预览，点右上角进度重新打开。完成后可下载文件，项目库会自动刷新。手动移动项目后，点项目库旁的刷新按钮重新扫描。

<details>
<summary>项目文件在哪里？</summary>

每次创作都有独立目录，先看 `projects/任务名/index.md`。例如小行星任务的入口是 `projects/pilot/index.md`。

```text
projects/任务名/
├── index.md                任务入口
├── work/                   正文、素材索引、当前策划稿
│   └── project/            可编辑的 Remotion 工程
├── proofs/                 单项样片，按需生成
└── revisions/r001/         首个修订示例
    ├── 01-source/          原文与来源记录
    ├── 02-research/        观点、证据及限制
    ├── 03-script/          开场备选、口播稿和发音
    ├── 04-audio/           人声、字幕和对齐数据
    ├── 05-plan/            分镜、时间轴和声音安排
    ├── 06-project/         该版本的工程快照
    ├── 08-export/          MP4 和封面
    ├── 09-social/          各平台文案
    └── 10-qa/              采样画面、响度和交付检查
```

</details>

## 复现案例与进阶操作

<details>
<summary>用三个命令复现帧率案例</summary>

完成标准安装后，在项目根目录运行。这里用仓库自带的横屏小行星 MP4 作为素材，编号 `M90` 与[第二镜配置](examples/frames-plan.json)对应。无需先渲染小行星样片。

```bash
node src/cli.ts start --job frames --request examples/frames-request.json
node src/cli.ts media --job frames --assets M90 --file docs/readme/orbit-wide.mp4
node src/cli.ts resume --job frames --plan examples/frames-plan.json
```

第一步出现 `needs_agent` 是正常的。通常由当前 Agent 阅读资料并制作策划稿，本例在第三步直接载入现成的分镜。若 `frames` 已有同名任务，给三个命令换上同一个新任务名。示例使用 Serena 和未来电子配乐。想匹配图中的青绿色，在编辑器选择「横屏 → 画面」，将主题色改为 `#60DFD1`，再保存导出。

</details>

<details>
<summary>在终端打开编辑器、比较音色、重导和检查</summary>

以下命令按需单独运行。`pilot` 可换成自己的任务名。

| 目标 | 在项目根目录运行 |
| --- | --- |
| 生成小行星样片 | `npm run pilot` |
| 刷新总面板，然后打开 `projects/index.html` | `npm run dashboard` |
| 启动[中文编辑器](http://127.0.0.1:3698/) | `npm run editor` |
| 启动 Remotion Studio，打开终端提示的网址 | `npm run studio -- --job pilot` |
| 用同一份口播试听九种预设 | `npm run audition -- --job pilot` |
| 调整口播稿 `work/plan.json` 后继续制作 | `node src/cli.ts resume --job pilot` |
| 重导已保存的画面修改 | `node src/cli.ts export --job pilot --target changed` |
| 查看任务状态和修订记录 | `node src/cli.ts inspect --job pilot` |

编辑器仅监听本机。预览会运行工程内的 React 组件，请只打开可信工程。总面板含本机项目资料，不要把整个页面或项目目录发到网上。

</details>

## 微信文章与网页素材

发原链接即可。程序检查同一任务保存的网页和本次请求后下载的 HTML，未匹配时直读原文。若直读失败，还会查找本机已核验的同页存档。首次访问受限且没有副本时，Agent 在权限允许的情况下使用宿主指定的浏览器。登录、验证或付费访问由有权访问的用户处理。

若浏览器不允许自动操作，看到完整正文后按 **⌘S**，选「网页，只有 HTML」，以任意文件名存入 Mac 的「下载」目录。无需复制正文。等待期间会自动匹配，超时后告诉当前 Agent「已保存」即可续做。也可以直接将同页文件放到 `projects/<任务名>/wechat-article.html`。

<details>
<summary>同页匹配、等待和恢复任务</summary>

- `node src/cli.ts wechat-wait --job 任务名 --seconds 180` 仅在本机限时检查文件。匹配成功进入 `needs_agent`，由当前 Agent 会话核实内容并继续制作。
- `node src/cli.ts resume --job 任务名` 在缺少来源时重新匹配并尝试直读，不覆盖已有来源。历史副本有可能早于作者的修订，请留意 `work/source.json` 的 `recoveredFrom`、抓取或保存时间。

程序只在下载目录顶层筛选本任务创建后修改的 HTML，检查文件头后再解析符合网址特征的候选。会核对网页原文标识、标题、公众号及正文，保留图片和视频候选。不会读取浏览器登录信息，也不会上传网页。下载的 HTML 归你保管，任务目录只为已核验来源增加本机校验记录。

</details>

<details>
<summary>检查正文、提取素材链接或从截图裁剪图片</summary>

常规解析失败、只返回少量文字或丢失大量段落时，程序会尝试直接读取已取得页面的正文区域，并提取图片、懒加载图、背景图和视频链接。总面板的「项目文件」可打开纯文本和图片链接。完整原文在 `work/article.txt`，图片网址在 `work/image-links.txt`，素材编号、图注和视频网址在 `work/media-candidates.json`。

只取得公开片段时，文件单独存入 `work/partial/`，可用 `media` 查看和取材，确认全文后才进入编稿。只有验证提示、没有文章内容时无法从该响应取得正文和配图。导入完整的同页 HTML 时会核对网页的原始链接。经核对的纯文本中可以用 `![图注](https://example.org/image.jpg)` 保留配图，链接会与朗读文本分开。

如果无法下载图片，但有可使用的本地网页截图，可以在正文恢复前先导入。示例中的四个数字分别为左上角横坐标、纵坐标、宽、高，单位为原图像素。只会保存裁剪后的新素材，不改动截图。请核对授权并避开头像、评论及其他个人信息。

```sh
node src/cli.ts media --job orbit-01
node src/cli.ts media --job orbit-01 --assets M90 --file screenshot.png --crop 40,120,900,600
```

</details>

## 换成自己的频道

一个项目使用同一套核心代码。私人配置和素材留在本机，详见[维护与按需同步](docs/maintenance.md)。

首次配置时将[示例配置](examples/profile.json)复制到 `.local/profile.json`。如果已有个人配置，请先备份，再按需修改频道名、主题色、署名、实际读音与结束语。新任务会读取这份配置，历史作品保留原样。

- 默认模式使用 `"media":"standard"`。替换 `templates/remotion/public/brand/logo.png` 及 `end-9x16.mp4`、`end-16x9.mp4`。两段片尾需同帧数、30 fps、带音轨，分辨率分别为 1080 × 1920、1920 × 1080。安装器仅在目录缺失时生成默认两秒片尾。
- `assets/sound/index.html` 可离线试听。安装时本地生成 30 段简易循环配乐、60 个动作音效、10 个环境音和 5 个提示音。可导入授权音乐。
- 安装 Qwen 后默认使用预设 Uncle_Fu。也可以[试听九种音色或导入授权录音](docs/07-local-narration.md)、[设置本机默认旁白和分段情绪](docs/agent-skill.md#可选的多情绪克隆)，或[导入音乐并调整混音](docs/08-sound.md)。
- 使用独立素材库时先将完整品牌目录和声音库分别放进 `.local/media/brand/` 和 `.local/media/sound/`，再在个人配置中设置 `"media":"personal"`。将已登记的音色 ID 填入 `personalVoice` 后，可用 `--voice personal` 选择本人声音。

## 常见问题

| 情况 | 操作 |
| --- | --- |
| 只想轻量试听 | `bash Install.command --lite` 跳过模型，需可用的 macOS Tingting 或已配置的本机音色。系统语音只用于个人本机试听。 |
| 大权重下载较慢 | `SESTIDX_MIRROR=modelscope bash Install.command` 切换大文件来源，仍校验固定摘要。其余小文件仍需访问 Hugging Face。 |
| 渲染启动失败 | 检查本机可监听回环端口、有足够磁盘空间、可访问浏览器下载站，再重跑安装器。 |
| 更新版本 | 备份 `.local/media`、`.local/voices`、`.local/profile.json`、`assets/sound`、品牌目录和 `projects`。Git 安装可在干净工作树执行 `git pull --ff-only` 后重跑安装器。ZIP 安装请解压到新目录，迁移个人数据后重新安装，避免直接搬移 Python 虚拟环境。 |
| 开发验证 | 安装后执行 `npm run check`、`npm test`。测试默认配置时使用没有私人配置的独立目录。 |

## 隐私与许可

完整工作流需要能读写文件和执行本地命令的 Agent 会话。网页请求、会话处理以及依赖下载会使用网络。本地 Qwen 推理和 Remotion 渲染使用你的 Mac。可选 Azure Speech 需另设 `SPEECH_REGION`、`SPEECH_KEY`，先用 `node src/cli.ts dub --job 任务名` 预估，仅在明确同意发送台词及费用后启用云端合成。不要把密钥、参考录音、私有文章或生成目录提交到 Git。

原创源码和程序生成的入门样片素材按 [MIT](LICENSE) 提供。个人定制案例开放观看和编辑体验。原片、分轨、品牌标识、配图和视频片段不适用上述 MIT 许可，其他用途请另行取得相应授权。

第三方依赖与模型适用各自条款，使用前请查阅 [Remotion 许可](https://www.remotion.dev/docs/license)、[Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 和所用权重的模型卡。仅使用本人或已获授权的声音。发布前请核对原文、配图、商标、音乐和录音使用权，复听专有名词、字幕和片尾，并按平台要求标识合成内容。
