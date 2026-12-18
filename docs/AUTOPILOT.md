# Wish Teams 的执行规则

所有 Wish 会话由 AgentTeams 管理成员、任务依赖、消息、重派和恢复。Wish 提供角色、工具限制、Poteto 方法和最终验收。旧会话兼容入口仅复用预设和历史记录。

## 先确认要解决的问题

Kimi 直接回答讨论。明确的开发请求按可独立验收的结果划分，保留原话中的约束与不做项。查得到的事实交给 DS。默认自主推进，关闭任务提问弹窗。Kimi 对普通决策选用可逆的默认方案，缺少授权的操作留待处理，其余任务继续。宿主权限控制保持有效。

## 按任务组织团队

- 一次 agent_teams_create 提交 plan.members 和 plan.tasks。每项任务指定 assignee、预期结果和验收办法。Kimi 默认直接执行已授权的任务。用户要求先审批时才暂存计划，面板批准后不再询问。扩大权限或不可逆操作仍需明确授权。待确认时不启动成员。通过聊天确认时引用后续消息中的确认文字。
- 以成员名选择分工，数字后缀表示同类多名成员。build 负责核心实现，develop 同时打磨独立界面或测试。role 写职责，writeRoot 单独填唯一可写相对目录或文件，例如 `{"name":"build","role":"机制基座","writeRoot":"citadel/"}`。旧计划仍识别纯路径 role。任务的 inScope 只能收窄权限，outOfScope 一律禁止。实现和修复必须交给 build 或 develop。权限失败先核对路径，再重派原任务。单个写入者可以用点号表示整个项目。最多四名写入者和三名其他成员，最多一名 M4。共用一个项目，不自动创建 worktree。
- 只有真正的前置条件才列入 dependencies。开发者先商定接口，独立部分直接开始。需要查证时使用 scout，需要复现时用 investigate。只有出现偏离、矛盾或重复失败时才安排 recover。verify 在依赖完成后运行真实检查。rea 仅做本地制品摘要。model 和 visual 只创建新资产。
- 新需求到来时复用团队。先检查已有成员，缺人时调用 agent_teams_add_member，然后 agent_teams_create_task。用 agent_teams_edit_plan 修改计划，用 agent_teams_reassign_task 处理未完成的任务。先转派未完成工作，再移除闲置成员。成员用 agent_teams_send_message 发送证据，不能创建下级团队。
- 每次更新使用当前 attempt_id。成员必须提供完成证据。两个相同测试失败后，工具提示开发者向队长请求独立调查或纠偏。由队长按需增员，后台没有额外的模型轮询。

## 方法注入

[poteto.json](../po06/lib/poteto.json) 保存 22 条编号方法和 2 条补充。quote 为来源短摘，steps 为本项目编写的执行要求。角色常驻规则和当前任务的专项规则在 [poteto.js](../po06/lib/poteto.js) 组合。使用任务标题、描述或目标中的明确标签，缺少标签时对照中英文用词。一次最多两项专项内容。仅显式标签允许加载删减与清理注释的方法。

| 角色 | 专项标签或固定要求 |
|---|---|
| Kimi | 复述目标、自动化输入与例外、单次提问、进度接续、讲清结论 |
| build、develop | performance、invariant、prototype、architecture、migration、verify、simplify、comments |
| scout | reframe、process、transfer、background，主动找改变决策的专业遗漏 |
| investigate、verify | 先复现，给出实际检查、反例和覆盖范围 |
| recover | 推翻或验证共同前提，找到可以恢复的位置 |
| visual | 在相同输入和视图下对比已有成品 |

示例任务标题可写成 `[migration] 对齐原导出的空值和错误行为`。触发条件只选择方法，不改变模型的权限。

## 验证与交付

测试走 wish_test。宿主限制两个 CPU 核配额、2 GiB 内存、128 个进程与线程、70 秒。项目只读，临时目录独立，禁网。禁止直接 bash。investigate 需要观察到真实结果，verify 需要当前尝试中成功的隔离检查。失败命令必须复验。测试回执按尝试隔离，重启后未完成的验证需要重新运行。

完整验收先建立原生 Goal。保留失败记录，修复要关联原任务或覆盖所有发现，独立复验需依赖修复且给出通过的命令与验收记录。暂停或阻塞后恢复同一目标沿用原团队。所有必要任务有结果后再尝试结束，插件从交付记录选取实际文件，发起一次 Desktop 终验。通过后再次提交完成请求只核对回执。若发现缺陷、证据不足或自动验收连接失败，当前 Goal 进入 blocked，停止自动续跑。保留已有的派审记录与验收结果。验收回执绑定目标版本、团队记录和交付文件，要求界面证据时需提供对应操作。团队看板将成员交付与 Codex Desktop 验收分开展示。终审条目提供模型、结论与会话链接。确认关闭后再归档。普通任务不会发起 Desktop 终验。旧记录不会自动转换为新团队的验收证据。
