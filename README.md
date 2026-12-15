# Poteto Wish Coding · Wish PTC

在 DSH 里，直接和 Kimi 聊天。你可以一次交代几件事，随时补充、暂停其中一件，或只讨论想法。Kimi 负责跟进和汇报，开发、调查和验收各自保留独立记录。

> 给博客加暗色模式，再修一下 CSV 导出乱码。先看看公开主题库，别换现有依赖。导出字段要改的话先问我。

Kimi 会把暗色模式和导出分开处理。DS 可以一边查主题库，GLM 一边核对现有实现。影响选择的偏好会出现在 DSH 原生问题卡片里。五秒后仍可回答，未回答的事项保留等待状态。打开对话顶部或右侧的 **愿望进展** 查看任务和证据。

| 角色 | 负责的工作 |
| --- | --- |
| K3.1 Pro | 对话、拆分愿望、转交用户决定、汇总结果。不读终端或仓库。 |
| GLM 5.4 | 计划、实现、验证和修复。共享目录一次只启用一个写入者。 |
| DeepSeek Flash | 只读查证、查 GitHub、补专业盲点。开发中的查证直接给对应的 GLM。 |
| MiniMax M4 | 依据证据分析长程偏离，或在指定目录新建模型资产。 |
| Codex Desktop | 整个 Goal 就绪后独立验收一次，再由 Kimi 汇报。普通聊天和中间阶段不发起验收。 |

## 安装与升级

1. 使用 Node.js 22 或更新版本，在仓库根目录运行 `npm pack --ignore-scripts`。用 DSH Desktop 安装生成的包并启用 bundle。沿用原插件标识，升级时仅保留一个加载项。
2. 按 [配置示例](examples/profile.patch.yml) 匹配已有的模型、供应商与本机 Codex Desktop。已有 profile 指定了默认模式时，将 `agent-preset-registry` 的 `default` 设为 `wish-ptc`。模型凭据由宿主管理。
3. 重载后新开会话，确认模式为 **Wish PTC**。普通 PTC 仍可手动选择。默认关闭旧版发送增强、Options 和旧 PTC 监督工作流。没有 Desktop 或验收证据不足时，Goal 不会被标成通过。

运行 `npm test` 和 `npm run pack:check` 检查插件与发布内容。

[提示词索引](docs/KEYWORDS.md) · [流程与权限](docs/AUTOPILOT.md) · [SuperAgent 来源](THIRD_PARTY_NOTICES.md) · [许可证](LICENSE)
