# Poteto Wish Coding · Wish Teams

在 DSH 里和 Kimi 讨论需求。明确要做的工作由 [AgentTeams](https://github.com/NanmiCoder/dsh-agent-teams/tree/1a75e07e5e287632e53bfe7c2427933b441ed323) 拆成团队任务。Kimi 负责分工和汇报，成员直接交换接口约定、失败现象和验证结果。Kimi 默认直接启动已授权的工作。明确要求先审批时，团队面板才等待确认。

> 给博客加暗色模式，再修一下 CSV 导出乱码。先看看公开主题库，别换现有依赖。导出字段要改的话先问我。

这个例子可以让 GLM 修复导出，DS 并行调查主题库并打磨界面。集成检查等待实际改动完成。未获授权时保留原导出格式，Kimi 继续其余工作并在最后说明。团队、成员、依赖和进度在「团队协作」面板查看。

| 角色 | 职责 |
|---|---|
| K3.1 Pro | 拆解多个愿望、动态增员、调整计划、汇报结果 |
| GLM 5.4 | 基础设施、明确清单、核心实现与集成，另有只读 REA 角色 |
| DeepSeek Flash | 需求补全、查证、独立开发、复现、纠偏和验证 |
| MiniMax M4 | 仅在需要建模或打磨已有视觉效果时单路参与 |
| Codex Desktop | 只在整个 Goal 交付时申请一次独立验收 |

[角色与触发条件](docs/AUTOPILOT.md) · [24 条方法及出处](docs/KEYWORDS.md) · [授权说明](THIRD_PARTY_NOTICES.md)

## 界面验收

在 Goal 中写明网页或原生应用的入口和要验证的操作。Codex Desktop 在一次验收中用 Browser Use 操作内置浏览器，用 Computer Use 操作原生窗口。两端都要求时，每端都需要独立的操作和前后画面。缺少工具或证据时标为未验证。Worker 负责开发和本地测试。纯代码与实验报告按原目标验收，无需安装 Ego。

## 安装与升级

1. 使用 Node.js 22.19+ 或 24+。取上方固定提交的 AgentTeams 0.1.34，在其目录执行 `npm pack --ignore-scripts` 并解压到独立目录，保留上游 LICENSE。
2. 在本仓库执行 `node po06/scripts/prepare-teams.mjs /absolute/path/to/unpacked/package`，参数指向上一步解压出的 package 目录。脚本对新副本执行一次。上游更新时重新验证适配。
3. 在本仓库执行 `npm pack --ignore-scripts`。将解压后的 Wish 与适配后的 AgentTeams 分别作为链接 bundle 加入同一个 DSH profile。按[配置示例](examples/profile.patch.yml)指定角色和验收配置。在 DSH 中选择 **Wish Teams**。模型菜单会显示固定开启的 Wish AgentTeams。无需点名或输入命令，讨论照常直接回答，执行任务默认交给团队。Wish 会话自动关闭 DSH 自带的第二套任务板。
4. 示例配置将 AgentTeams 的 maxMembers 和 DSH 每棵子代理树的 maxActiveSubagents 设为 30。后者也影响同一 profile 的其他模式。普通 PTC 和 Standard 不会自动组队。旧 wish-ptc 标识也运行同一套 AgentTeams。旧工单只供回看，未完成的历史工作需按当前目标重新派工。工作区的 `.agent-teams/` 含任务和消息，勿提交或共享。

运行 `npm test` 和 `npm run pack:check` 检查插件及发布内容。
