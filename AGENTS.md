# Sestid X 创作入口

在本项目中，用户单独输入一个公开文章或新闻网址，或要求将文案做成口播时，按 [.agents/skills/sestidx/SKILL.md](.agents/skills/sestidx/SKILL.md) 在当前会话连续执行到交付。用户指定仅总结、调研、开发、修复或只做某项物料时，以具体要求为准。

项目命令从此目录执行。程序的 needs_agent 阶段由当前会话完成内容创作与核验，避免把工作转交用户。只在正文确实无法取得或存在实质性决策时暂停。生成物留在 projects 下，保留已有工程和手工编辑。

首次安装或用户要求初始化时，运行 `bash Install.command`。遇到 Homebrew 交互安装，由用户在终端确认。复用已有安装时先执行 `bash Install.command --check`。若宿主 shell 未发现本机工具，在命令前加入 `export PATH="/opt/homebrew/opt/node@24/bin:/opt/homebrew/bin:$PATH"`。使用样片指令时运行 `npm run pilot`，自检和修复不得覆盖原有任务及用户的个性化品牌、声音和素材库。

用户需要查看项目列表或手动增删了项目文件时，运行 `npm run dashboard` 重新扫描，提供本机 `projects/index.html` 链接。

## 单一代码库与按需同步

- 从本项目根目录维护 src、templates、scripts、tests、安装器和 .agents/skills/sestidx，不再同步第二份源码。个人偏好放在 .local/profile.json，个人品牌与音频使用 .local/media，个人资料、原始文件和作品都不写进可公开代码、技能和示例。
- 常规创作与开发只改本地。用户明确要求同步到 GitHub 时，按 docs/maintenance.md 核对范围、基线和授权，运行 npm run sync:check，检查测试和实际差异。只提交获准文件。推送、标签、发行包及发布分别按用户授权范围执行。禁止把整个工作目录直接压缩公开。
