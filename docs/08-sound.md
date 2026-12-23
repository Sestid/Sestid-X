# 本地配乐、动作音效与 Studio 混音

标准目录为 `assets/sound`。若 `.local/profile.json` 设置了 `"media":"personal"`，下文曲库路径都改为 `.local/media/sound`，包括导入和试听。

默认曲库由 scripts/demo-assets.mjs 本地合成，包含 30 段配乐、60 个音效、10 个环境音和 5 个品牌音。

日常选曲、效果定位、混音和导出在本机完成。选择规则读取标题、主题、栏目词和口播内容，按标题稳定选取组内曲目。人工指定曲目时以曲目为准。需要补充素材时，当前 Codex 会话可按授权使用生成工具，只提供场景、情绪、节拍、乐器和时长等描述，然后试听、剪辑、登记。CLI 不会自行请求云端音频服务。

| 风格 | 默认适用内容 |
|---|---|
| `epic` 电影史诗 | 太空、天文、轨道 |
| `news` 紧张新闻 | 突发、危机、紧急信息 |
| `future` 未来电子 | 数码、评测、机器人 |
| `light` 轻松科普 | 生活、趣味、日常 |
| `documentary` 深度纪录片 | 商业、历史、人物 |
| `mystery` 科技悬疑 | 其他探索类主题及无匹配时的默认风格 |

## 命令与混音

在项目根目录运行。迁移后需要 Node.js 24、FFmpeg、FFprobe 和 `npm ci`。本地克隆另按配音文档安装和登记。保留整个 `assets/sound` 目录，页面直接读取同目录音频。

```sh
node src/cli.ts doctor
node src/cli.ts sounds
node src/cli.ts sound-index
node src/cli.ts start --job orbit-02 --file article.txt --voice clone:host-a --music epic
node src/cli.ts start --job orbit-03 --file article.txt --track epic-01 --no-sfx
```

两个 start 命令是独立示例。出现 `needs_agent` 时由当前会话按项目技能完成核查、写稿和分镜，再执行 `resume`。`--music auto` 是默认选择，`--music off` 同时关闭背景音乐和动作音效，保留口播及片尾。只关音乐可设 `sound.musicEnabled` 为 false。只关音效用 `--no-sfx`。

请求文件中的可选 `sound` 对象如下。指定编号使用 `track`，让系统挑选时省略这一项。

```json
{
  "sound": {
    "style": "epic",
    "track": "epic-03",
    "musicEnabled": true,
    "musicVolume": 0.7,
    "voiceVolume": 0.92,
    "sfxEnabled": true,
    "sfxVolume": 0.48,
    "duckingStrength": 0.4,
    "outroVolume": 0.95
  }
}
```

上例中的音量和压低强度是新项目默认值，范围为 0 到 1。压低强度 0.4 表示口播时音乐降到设定音量的 60%，即从 0.70 降到 0.42。程序按真实字幕起止时间提前 5 帧压低、结束后 9 帧恢复。正文末尾最长用 24 帧淡出，音效止于片尾前，品牌视频单独调音量。

一般只需指定风格，省略音量字段即可跟随默认设置。已有工程直接导出沿用已保存的音量。重建分镜时，手动调过的音量优先于新默认值。试听时重点检查首句、撞击声与数字重叠处和句尾轻声。若有遮盖，先降低对应的音效或增加配乐压低强度，再检查成片响度和峰值。

`plan.json` 每一行可选 `soundCue`。省略时按镜头类型、动画进度和相邻音效间隔安排。`"soundCue": "none"` 跳过当前镜头，`"soundCue": "brand-01"` 则从镜头首帧加入指定音效，替代该镜头的自动落点。手动指定的长音效可跨镜头持续到正文结束。

## 保存、重开与导出

```sh
node src/cli.ts studio --job pilot --port 3698
node src/cli.ts export --job pilot --target changed
node src/cli.ts inspect --job pilot
```

Studio 已运行时直接进入该实例，导出在另一终端运行。选择 Portrait 或 Landscape，修改 Props 后保存。八个独立可调项为 `musicEnabled`、`musicTrack`、`musicVolume`、`voiceVolume`、`sfxEnabled`、`sfxVolume`、`duckingStrength`、`outroVolume`。Studio 改曲只影响选中画幅的背景音乐，保留已经编排好的音效。要重新编排音效，修改工作请求或分镜再运行 `resume`。若与人工设置冲突，保留工程并核对冲突项。

每个工程保留生成时的配乐列表和音效轨，后续入库不会悄悄改变已交付的工程。新素材用于新建任务，或在支持混音的工程内更新 `work/request.json` 的 `sound.track` 后运行 `resume`。早期没有混音模块的任务继续使用原模板。需要升级时用原文和分镜派生新任务。回退时可关闭两个开关并保存，旧修订始终留在 revisions 下。

## 导入自己的素材

准备本地文件和一份描述 JSON，替换示例路径、真实来源和实际许可。素材编号使用小写英文、数字、连字符或下划线，不能重复。

```json
{
  "file": "/absolute/path/my-music.wav",
  "id": "space-theme-01",
  "title": "星际主题",
  "kind": "music",
  "group": "epic",
  "source": "填写作者及来源编号",
  "rights": "填写授权范围和凭证位置",
  "tags": ["宇宙", "平缓"]
}
```

执行 `node src/cli.ts sound-add --request sound-item.json`。配乐为 3–180 秒，导入时转为 48 kHz 双声道 MP3，首尾交叠处理会略微缩短时长。其他素材为 0.03–30 秒的 effect、ambient 或 brand，转成 WAV。动作组可用 hit、sweep、notice、tap、scan、pop、foley。程序校验现有目录、来源字段、音频和重复内容，并重建试听页。要停用素材，将对应条目的 `enabled` 设为 false 并运行 `sound-index`。请保留各自动匹配组的可用素材，缺项时按报错补齐。
