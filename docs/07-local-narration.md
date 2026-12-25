# 07 · 本地 Qwen 配音与九种音色试听

按连播顺序可选 Uncle_Fu、Dylan、Serena、Vivian、Eric、Ryan、Aiden、Ono_Anna、Sohee。命令行可以写 `--voice Ono_Anna`，请求文件可以写 `"voice":"qwen:Ono_Anna"`。

运行 `npm run audition -- --job pilot` 重新生成。换成有策划稿的任务名，可自动导出同稿九声到 `projects/任务名/auditions/compare-版本号/`。文件包括 index.html、all.mp3 和 report.json。长稿的 MP3 达到 12 MiB 时请把页面和 MP3 放在同一目录。批量对比保留自然语速，单独指定音色时按原任务的时长和片尾约束适配。

## 本地克隆和音色库

### 录音入库

使用自己或已获得明确授权的声音。选 3–30 秒清楚的单人录音，保留自然停顿，尽量避开混响、其他人说话和音乐。每段单独入库，转写按真实发音填写。文件名可用本机绝对路径，from 和 to 是可选的起止秒数。为防止覆盖，ID 使用 1–40 位小写字母、数字、下划线或连字符，首位用字母或数字，保留 all。下面为示例，实际使用时替换录音路径、范围和台词。把 JSON 放在本机私有位置，或经标准输入传入。

```json
{
  "id": "host-a",
  "label": "主持人 · 讲解",
  "file": "/本机录音目录/主持人.m4a",
  "from": 0.3,
  "to": 6.9,
  "text": "你有没有想过，我们是怎么知道一颗小行星绕一圈需要多长时间的？"
}
```

```sh
node src/cli.ts voice-add --request .local/host-a.json
node src/cli.ts voices
npm run audition -- --job pilot --voice clone:host-a
npm run audition -- --job pilot --voice clone:all --seed 86
node src/cli.ts start --job new-story --file article.txt --voice clone:host-a
node src/cli.ts voice-archive --voice clone:host-a
node src/cli.ts voices --archived
node src/cli.ts voice-restore --voice clone:host-a
```

导入时只在本机裁切、做高通和轻度降噪、调整峰值并转为 24 kHz 单声道 WAV。参考音频、逐字稿保存在 `.local/voices/ID/`，原件不动。归档将资料移到 .archive 目录，停用后重新合成前要先恢复。归档保留历史试听、缓存、已生成的音视频和原始文件。导出项目含合成的人声，分享前请确认授权范围。

### 试音和成片

- `clone:all` 只用于批量试听。使用相同的朗读稿和种子，每条音色独立对齐。单独选择时使用 `clone:ID`。原任务有逐句成品录音时优先播放成品录音。
- 执行 `npm run audition -- --job pilot --voice clone:host-a --as pilot-host` 可以保留原工程并派生一次新导出。缺模型或未授权的克隆音色会停止。
- 安装预设模型后新建任务默认使用 Uncle_Fu，可在本机[改为个人多情绪配音](agent-skill.md#可选的多情绪克隆)。为实现字幕对齐，按语义分组合成后用本地 ForcedAligner 计算时码，导出后请复听专有名词和句尾。
