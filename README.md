# Poteto Wish Coding · Wish PTC

在 DSH 里，直接和 Kimi 聊天。你可以一次交代几件事，随时补充、暂停其中一件，或只讨论想法。Kimi 负责跟进和汇报，开发、调查和验收各自保留独立记录。

> 给博客加暗色模式，再修一下 CSV 导出乱码。先看看公开主题库，别换现有依赖。导出字段要改的话先问我。

Kimi 会把暗色模式和导出分开处理。DS 可以查主题库和开发界面，GLM 负责导出和集成。影响选择的偏好会出现在 DSH 原生问题卡片里。五秒后仍可回答，未回答的事项保留等待状态。打开对话顶部或右侧的 **愿望进展** 查看任务和证据。

| 角色 | 负责的工作 |
| --- | --- |
| K3.1 Pro | 对话、拆分愿望、转交用户决定、汇总结果。不读终端或仓库。 |
| GLM 5.4 | 核心开发、集成和逐项验证。 |
| DeepSeek Flash | High 档独立开发、隔离复现。资料查证使用单独的只读角色。 |
| MiniMax M4 | 独立跑测试，在普通会话和 Goal 中按证据纠偏。建模仍使用独立资产目录。 |
| Codex Desktop | 整个 Goal 就绪后独立验收一次，再由 Kimi 汇报。普通聊天和中间阶段不发起验收。 |

一个愿望也能并发完成。例如「给应用加本地保存」可以让 GLM 写存储、DS 写界面、M4 检查旧存档。改动完成后再自动跑联合回归。每个对话最多同时处理三个写入工单和两个只读工单，同一写入区域依次修改。小修可以只派一个人。

开发中发现问题时，执行者可以申请独立复现或纠偏，结果直接回到原任务。两次修改后同一检查反复报相同错误时，可自动触发一次 M4。原检查通过前保留阻塞状态。详见[触发与权限](docs/AUTOPILOT.md)。

## 安装与升级

1. 使用 Node.js 22 或更新版本，在仓库根目录运行 `npm pack --ignore-scripts`。用 DSH Desktop 安装生成的包并启用 bundle。沿用原插件标识，升级时仅保留一个加载项。
2. 按 [配置示例](examples/profile.patch.yml) 匹配已有的模型、供应商与本机 Codex Desktop。已有 profile 指定了默认模式时，将 `agent-preset-registry` 的 `default` 设为 `wish-ptc`。模型凭据由宿主管理。
3. 重载后新开会话，确认模式为 **Wish PTC**。普通 PTC 仍可手动选择。默认关闭旧版发送增强、Options 和旧 PTC 监督工作流。没有 Desktop 或验收证据不足时，Goal 不会被标成通过。

运行 `npm test` 和 `npm run pack:check` 检查插件与发布内容。

[提示词索引](docs/KEYWORDS.md) · [流程与权限](docs/AUTOPILOT.md) · [SuperAgent 来源](THIRD_PARTY_NOTICES.md) · [许可证](LICENSE)
