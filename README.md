# Poteto Wish Coding · Wish Teams 与 Wish PTC

在 DSH 里，直接和 Kimi 聊天。你可以一次交代几件事，随时补充、暂停其中一件，或只讨论想法。Kimi 负责跟进和汇报，开发、调查和验收各自保留独立记录。

## Wish Teams

可将并发调度交给 [NanmiCoder/dsh-agent-teams 0.1.34](https://github.com/NanmiCoder/dsh-agent-teams/tree/1a75e07e5e287632e53bfe7c2427933b441ed323)。新会话选择 **Wish Teams**，在「团队协作」面板查看任务、成员和依赖。默认先审计划，明确要求自动执行可直接启动。旧 Wish PTC 会话保留原来的调度和记录。不要同时开启 DSH 内置的团队开关。

Kimi 在一次建队请求里指定成员名、任务和依赖。build、develop 的 role 字段填写各自独占的目录或文件，单个写入者可使用 `.`。最多四个写入者和三个其他成员。verify 需要当前尝试的隔离测试回执。只给完整 Goal 申请一次 Desktop 验收，验收前保留团队。团队状态和消息在项目的 `.agent-teams/` 下，勿提交或共享。这个模式使用当前工作区，跨 worktree 派工仍选 Wish PTC。

安装此可选模式时，将上游指定提交用 `npm pack --ignore-scripts` 打包后解压，在解压目录保留上游 LICENSE。运行 `node po06/scripts/prepare-teams.mjs /absolute/path/to/package` 准备本地兼容版本，再将它与本插件都作为链接 bundle 加入 DSH。设置 agent-teams 的 `slashCommand: false`、`memberMaxDepth: 0`、`maxMembers: 7`，设置 dsh-wish-specializer 的 `wishPTC.teams: true`，默认模式设为 `wish-teams`。升级时重新验证适配，避免商店更新覆盖本地补丁。

## Wish PTC

> 给博客加暗色模式，再修一下 CSV 导出乱码。先看看公开主题库，别换现有依赖。导出字段要改的话先问我。

Kimi 会把暗色模式和导出分开处理。DS 可以查主题库和开发界面，GLM 负责导出和集成。影响选择的偏好会出现在 DSH 原生问题卡片里。五秒后仍可回答，未回答的事项保留等待状态。打开对话顶部或右侧的 **愿望进展** 查看任务和证据。

| 角色 | 负责的工作 |
| --- | --- |
| K3.1 Pro | 对话、拆分愿望、转交用户决定、汇总结果。不读终端或仓库。 |
| GLM 5.4 | 明确清单、批量修改、核心开发、集成与逐项验证。 |
| DeepSeek Flash | 需求补全、独立功能与界面打磨、原型、复杂故障调查、独立代码审查与测试、纠偏。 |
| MiniMax M4 | 仅在明确的建模或视觉打磨任务中单路运行。 |
| Codex Desktop | 整个 Goal 就绪后独立验收一次，再由 Kimi 汇报。普通聊天和中间阶段不发起验收。 |

一个愿望也能并发完成。例如「给应用加本地保存」可以让 GLM 写存储、DS 写界面、另一个 DS 检查旧存档。改动完成后再自动跑联合回归。每个对话最多同时处理四个写入工单和三个只读任务（含补全），同一写入区域依次修改。小修可以只派一个人。

并行开发者可以直接交换简短的接口约定与失败证据，不会因此另起会话。GLM 按需只读检查本地制品元数据。开发中发现问题时，执行者可以申请独立复现或纠偏，结果直接回到原任务。两次修改后同一检查反复报相同错误时，可自动触发一次 DS 纠偏。原检查通过前保留阻塞状态。详见[触发与权限](docs/AUTOPILOT.md)。

Wish PTC 的开发者只能在分配的项目内编辑。测试需要 Linux、DSH 独立进程组、可委托的 cgroup v2 和 bubblewrap。每条测试最多 2 GiB、128 个进程与线程合计、两个 CPU 核的时间配额，70 秒超时。限制不可用时停止测试并报告缺口。

## 安装与升级

1. 使用 Node.js 22 或更新版本，在仓库根目录运行 `npm pack --ignore-scripts`。用 DSH Desktop 安装生成的包并启用 bundle。沿用原插件标识，升级时仅保留一个加载项。
2. 按 [配置示例](examples/profile.patch.yml) 匹配已有的模型、供应商与本机 Codex Desktop。已有 profile 指定了默认模式时，将 `agent-preset-registry` 的 `default` 设为 `wish-ptc`。模型凭据由宿主管理。
3. 重载后新开会话，确认模式为 **Wish PTC**。普通 PTC 仍可手动选择。默认关闭旧版发送增强、Options 和旧 PTC 监督工作流。没有 Desktop 或验收证据不足时，Goal 不会被标成通过。

运行 `npm test` 和 `npm run pack:check` 检查插件与发布内容。

[提示词索引](docs/KEYWORDS.md) · [流程与权限](docs/AUTOPILOT.md) · [SuperAgent 来源](THIRD_PARTY_NOTICES.md) · [许可证](LICENSE)
