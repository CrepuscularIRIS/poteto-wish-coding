# Poteto Wish Coding · Wish Teams

在 DSH 里和 GLM 5.4 讨论需求。明确要做的工作由 [AgentTeams](https://github.com/NanmiCoder/dsh-agent-teams/tree/1a75e07e5e287632e53bfe7c2427933b441ed323) 拆成团队任务。GLM 队长 负责分工和汇报，成员直接交换接口约定、失败现象和验证结果。GLM 队长 默认直接启动已授权的工作。明确要求先审批时，团队面板才等待确认。

选择 **Wish Teams** 即可。GLM 队长通过 DSH 的 PTC 执行器批量调度。新成员使用团队专用的 Minimal 精简预设，保留按角色分配的工具、任务提示和独立测试。普通 PTC、Minimal 和 Standard 的配置保持原样。

> 给博客加暗色模式，再修一下 CSV 导出乱码。先看看公开主题库，别换现有依赖。导出字段要改的话先问我。

这个例子可以让 GLM 修复导出，DS 并行调查主题库并打磨界面。集成检查等待实际改动完成。未获授权时保留原导出格式，GLM 队长 继续其余工作并在最后说明。团队、成员、依赖和进度在「团队协作」面板查看。

| 角色 | 职责 |
|---|---|
| GLM 5.4 队长 | 拆解多个愿望、动态增员、调整计划、汇报结果 |
| K3.1 Pro | 遇到复杂依赖或方案分叉时，编写计划和评估恢复路径，最多一名 |
| GLM 5.4 开发 | 基础设施、明确清单、核心实现与集成，另有只读 REA 角色 |
| DeepSeek Flash | 短计划、需求补全、查证、独立开发、复现、纠偏和验证 |
| MiniMax M4 | 低频接手薄弱方案、创意与视觉、明确范围的疑难实现。同队最多一名 |
| Codex Desktop | 只在整个 Goal 交付时申请一次独立验收 |

[角色与触发条件](docs/AUTOPILOT.md) · [离线提示词手册](docs/POTETO.html) · [角色规则与旧清单](docs/KEYWORDS.md) · [57 个外部来源](docs/POTETO-SOURCES.md) · [授权说明](THIRD_PARTY_NOTICES.md)

用浏览器打开下载后的 `docs/POTETO.html`，可按开发阶段、角色、任务和英文原文检索。[从需求到验收](docs/AUTOPILOT.md#从需求到验收)列出责任人、触发条件和交付依据。手册收录固定版本的 117 份 pstack 文档、24 条旧清单和 57 个外部来源索引。运行时只读取本地规则。方法命中不会自动增员或打开新权限。

## 自动审查与结案

- 新交付先建立一个 Goal。GLM 负责核心实现和整合，DS 同时推进互不冲突的开发、查询和复现。代码或建模交付在 30 个成员名额内预留一个独立的 DS verify。纯查询不额外派审。
- DS 和 Kimi 与开发成员共用 Worker 权限配置。未指定输出路径的规划、调查与审查成员按团队和成员名分别写入 `.wish-work/`，可以保存计划、复现脚本和审查报告。复核成员不改被审文件。
- 普通计划自动合并审查，复用已经覆盖交付的 verify 依赖。正式 implementation 和 repair 按任务绑定审查，已有复算先完成，相关整合等待审查。多个 verify 可并行。审查失败按 AgentTeams 原有规则返工，缺少可执行修复方案时交给 GLM 队长。
- 正常进度留在看板。异常、阻塞和用户消息仍能唤醒 GLM 队长。最后由 DSH 的 Goal 回合发起结案，第一次 complete 触发 Desktop，验收通过后再次 complete 只登记完成。一个原生 Goal 对应一张验收工单。发出后，修改目标、修复、恢复会话或输入“重试 Codex 验收”都不会再派单。新工单优先沿用同一项目原有的空闲验收对话，只认本次回复。发现缺陷时，单一 GLM 交付任务沿用原权限自动返工，DS 本地复核。其他情况由队长按已有权限分派。局部复核不代表新版已通过 Desktop 验收。
- 升级时同时更新 Wish 和按下方脚本适配的 AgentTeams。新建团队使用新策略，已有审查记录不回填。

## 主会话接管

在 Desktop 的 `dsh-wish-specializer.config.wishTeams` 下设置 `captainFallback: true`，并在主会话选择 Full Access。默认关闭。成员遇到拒写、只读挂载、内存或超时限制时，报告 `CAPTAIN_HANDOFF`、文件路径和已有证据。成员停止执行后，队长可使用宿主的文件工具与 bash 接手集成和构建。宿主仍检查权限。暂停团队、降低主会话权限或切换模式会停止接管。独立复核和最终验收仍按原流程执行。

### Worker 权限

在同一 `wishTeams` 下设置 `workerAccess: inherit`。仅当当前队长和新成员都已由 DSH 授予 Full Access 时，开发、规划、调查、恢复和验证成员的 `wish_exec` 在真实项目目录调用主机 Bash，使用主机 HOME、网络和权限，不套用插件的 2 GiB 沙箱。切换项目、换队或队长降权后会拒绝新的主机命令。已经发出的命令不会被追溯撤销。已有低权限会话不会自动提权。省略配置则维持原有 Workspace Write 上限。

工单、目录授权、文件工具的写入范围、并发数量与命令检查保留。主机 Bash 可以访问授权目录以外的数据，目录分工不能提供系统级隔离。仅在受信任的项目中开启。只读和专用资产角色保持原权限。`wish_test` 继续独立隔离，主机构建不能代替验证。

### DSH 命令保护

同层的 `commandSafety: true` 对加载本插件的 DSH profile 内各模式生效。启用队长接管或 Worker 权限继承时自动强制开启。内置 [CC Safety Net](https://github.com/kenryu42/cc-safety-net) 的本地命令检查，并额外拒绝显式 rm、关机、重启、服务重启和终止进程等命令。覆盖 bash、ops_bash、wish_exec、wish_test 等入口。检查失败、只提供 script_path 或无法确认工作目录时拒绝执行。不会修改系统 shell、Codex 或其他应用的配置。

检查对象是传入的命令文本。保守规则可能误拦包含这些词的命令。脚本内部、依赖的安装钩子、动态生成的命令、直接文件工具及其他插件自有执行器不受完整约束。需要强隔离时保留 Workspace Write 或只读模式。

## 界面验收

在 Goal 中写明网页或原生应用的入口和要验证的操作。Codex Desktop 在一次验收中用 Browser Use 操作内置浏览器，用 Computer Use 操作原生窗口。两端都要求时，每端都需要独立的操作和前后画面。缺少工具或证据时标为未验证。Worker 负责开发和本地测试。纯代码与实验报告按原目标验收，无需安装 Ego。

## 安装与升级

1. 使用 Node.js 22.19+ 或 24+。取上方固定提交的 AgentTeams 0.1.34，在其目录执行 `npm pack --ignore-scripts` 并解压到独立目录，保留上游 LICENSE。
2. 在本仓库执行 `node po06/scripts/prepare-teams.mjs /absolute/path/to/unpacked/package`，参数指向上一步解压出的 package 目录。脚本对新副本执行一次。升级时同步替换 Wish 与适配后的 AgentTeams，旧适配器仍会派出 Standard 成员。上游更新时重新验证适配。
3. 在本仓库先执行 `npm ci --ignore-scripts`，再执行 `npm pack --ignore-scripts`。将解压后的 Wish 与适配后的 AgentTeams 分别作为链接 bundle 加入同一个 DSH profile。按[配置示例](examples/profile.patch.yml)指定角色和验收配置。在 DSH 中选择 **Wish Teams**。模型菜单会显示固定开启的 Wish AgentTeams。无需点名或输入命令，讨论照常直接回答，执行任务默认交给团队。Wish 会话自动关闭 DSH 自带的第二套任务板。
4. 示例配置将 AgentTeams 的 maxMembers 和 DSH 每棵子代理树的 maxActiveSubagents 设为 30。后者也影响同一 profile 的其他模式。普通 PTC 和 Standard 不会自动组队。旧 wish-ptc 标识也运行同一套 AgentTeams。旧工单只供回看，未完成的历史工作需按当前目标重新派工。工作区的 `.agent-teams/` 含任务和消息，勿提交或共享。

运行 `npm test` 和 `npm run pack:check` 检查插件及发布内容。
