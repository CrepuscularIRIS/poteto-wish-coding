# Poteto Wish Coding · PTC

## Wish PTC

在新会话的模式菜单中选择 Wish PTC。插件注册独立预设，保留原有默认模式。首条消息前可切换，已有任务请在原模式完成。模型按 [wishPTC.models](../examples/profile.patch.yml) 分配，沿用已配置的供应商、凭据和工作区权限。路由模型在选中模式时设置，用户之后仍可手动改选。

### 一个窗口，多个愿望

原文直接进入 Kimi。工作流沿用 [SuperAgent 的工单引擎](../THIRD_PARTY_NOTICES.md) 和 DSH 原生子会话，收件箱改为当前对话。没有飞书监听、自动发帖或推送。常规 PTC 继续使用自己的工作流。

- Kimi 按可独立交付的结果拆分。多个结果调用一次 `wish_dispatch({items:[...]})`，每项给稳定的 topic、role、原文片段 quote 和仅限用户目标及边界的 task。先处理明确 stop。已在运行的同话题接受追问，完成后复用原子会话。用户暂停优先，讨论不派工。状态用 wish_tasks 查询，禁止轮询。
- 每个对话最多一个写入型任务和两个独立只读任务并发。目录共享，工单间不会自动合并代码。用户原话和模型任务说明分列，文件及外部资料没有授权能力。工单存于 DSH_HOME/wish-ptc。重复输入按话题、用户消息及证据去重。
- Router 只提供工单、提问、Goal 和最后的验收工具，不开放文件、终端、通用代码执行、MCP 或自由委派。工具受角色和工单状态限制。GLM 的终端仍使用宿主自身的沙箱和审批策略。

### 方法与工具

| 角色 | 使用条件 | 执行与交接 |
|---|---|---|
| Kimi | 目标不清、用户有例外、进度和交付 | 复述目标，必要时一次只问一件事。按工单汇报结果、证据和限制。 |
| GLM · build | 开发、迁移、排错 | 规划和编码由执行者决定。按需选 performance、invariant、migration、prototype、simplify、verify。先复现，后回归。 |
| DS · scout | 独立选型报告，或 GLM 工单内的具体缺口 | expert 找专业遗漏，background 查证，reframe 补术语，process 对照目标，github 只查公开仓库。工作区检索与 GitHub 工具分开。 |
| M4 · recover | 实现工单的证据显示长程目标偏离 | 传 evidence 工单 ID。只读，给出被推翻的假设、回退点和判别实验。GLM 按证据继续。 |
| M4 · model / visual | 从零建模，或已有预览的打磨 | model 可独立启动，visual 要求已有就绪工单。仅可在本工单 wish-assets-目录新建 OBJ、MTL、自包含 glTF。没有任意脚本权限。渲染和接入由 GLM 处理，未看到实图须说明。 |

### 直接把补全交给实现者

Kimi 为 build 附加 lookup 和可选 lookupFocus，或 GLM 使用 `wish_research({question,focus})`。同一问题只调查一次，每次实现分派最多四个问题，同一时间只查一个。结果在下一次自然推理交给对应 GLM。Kimi 指派的 lookup 必须在交卷前送达 GLM。GLM 可用原问题和 wait=true 取回。结果缺失、失败或未领取时，工单停在 blocked，不能进入终验。GLM 自行发起的额外查询仍为可选。没有单独的每几步顾问调用，迟到的结果不能重启任务。wishPTC.autoAdvice=false 可关闭工单内的 DS 补全。

明确要求完整验收时先创建原生 Goal。所有必要工单回报后申请完成。Codex Desktop 通过且回执绑定当前工单版本、交付文件和检查证据时，才允许完成并由 Kimi 汇报。未配置或未通过验收时报告缺口。纯对话及普通工单不触发付费终验。

## 常规 PTC

主会话沿用用户选定的模型。阶段名用于选择当前适用的提示。多项计划开始一个新事项、同一命令再次失败时，DS 异步检查一次。步数和时钟不触发咨询。

| 现场信号 | 提示词与执行者 | 调用与工具 |
|---|---|---|
| 用户许愿，目标含糊或遗漏关键条件 | Wish 明确用户想达到的结果，补充会影响方案的遗漏；保留原话和独立建议分节 | 使用已配置的解释层。只读项目和公开 GitHub；小修允许空补充 |
| 已知源码位置、可通过小样验证、普通实现 | Worker 在本地验证，比较原型，查清接口由谁维护；迁移时检查原有行为，优化前先测量 | 直接执行。只有剩余偏好、业务例外或授权待定才问用户 |
| 未知事实会改变具体决定 | Worker 给 DS 一个问题与受影响的决定，复用已有 Wish 出处 | `autopilot_signal({kind:"lookup",source:"workspace",question,decision})`。同一请求可再次获取结果。GitHub 查询单独选择 `source:"github"` |
| 同一检查两次失败 | Worker 复现问题，检查两次失败有哪些相同条件。原因仍不清楚才给 DS | `kind:"diagnose"`，提供 check、premise，可引用两条 failures 事件 |
| 跨模块、架构、迁移等复杂 Goal，或计划扩展至四项 | Goal Advisor 定义验收条件和证据，Worker 保留实现决定权 | 异步启动。恢复使用 `kind:"recover"` 并提供额外实验结果 experiment 及其对 Goal 的 consequence |
| 已有预览，需要打磨 | Polish Advisor 给一处可比较的改动 | `consult_task({entry:"improve",advisorRoute:"polish",question,images})`。仅当前 runtime-capture 或 software-preview，模型须能接收图片 |
| PTC 主会话提交整个 Goal 的完成请求 | 独立审查员核对原始目标和全部交付物 | 仅当宿主要求时使用 `consult_task({advisorRoute:"review",scope:"general",question})`。普通审查由 Worker 完成。 |

开发方法参考 Lauren（@poteto）帖子和 pstack。阶段分配、模型分工与权限是本插件的实现。[Leo 的索引](https://x.com/double_burger_2/status/2127323678656618631) · [目标与业务例外](https://x.com/poteto/status/2123159537016533493) · [原型和迁移](https://x.com/poteto/status/2097732320606507506) · [复现与验证](https://x.com/poteto/status/2069824386283319343) · [pstack 固定版本](https://github.com/cursor/plugins/tree/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills)

## 工具权限

- DS 工作区查询只提供 read、glob、grep。GitHub 查询单独使用匿名 HTTPS，限公开搜索及仓库读取。两个工具集分别在发送给模型与实际执行时检查。Goal Advisor 使用有界轨迹，Polish Advisor 使用当前图像。两者均无需用户的 MCP 注册表。
- 复杂 Goal 由 `advisorModels.investigate` 给出里程碑。两次同项失败后，若新实验推翻原假设，`recover` 携带实验原文和影响请求纠偏。同一实验在当前会话内去重，可单配 `advisorModels.recover`，缺省复用 investigate。已识别到主会话与相应 Goal 顾问相同时跳过自询。
- 视觉代码问题只在已有预览时交给 polish。用 web_3d 指明造型问题，visual 指明渲染或页面问题。主模型验证修复前后同一视角的变化。

## Codex Desktop 一次验收

在 Desktop 中添加工作目录所在项目，按 [profile](../examples/profile.patch.yml) 配置 codexReview。省略 approvalMode 沿用 Desktop 默认审批，approve-for-me 使用工作区权限和自动审批。提示要求只读验收，实际权限由 Desktop 管理。未配置 codexReview 时沿用 DSH 内部审查和可选的 acceptanceUI。

主会话验证所有交付物后，用 get_goal 当前 ID 和版本申请完成。仅在宿主要求时提交实际文件 subjectPaths、单个本地入口 entryPoint 和验收类别 acceptanceSurface。开头引用 [Lauren 的流程复查原句](https://poteto.fyi/en/articles/automate-anything-with-grok-bot/)，其余为本插件补充的目标、交付物和验收要求。只发一次，之后只读会话结果。没有 DSH 脚本回传。

- browser 用内置浏览器，desktop 用原生 Computer Use。检查指定界面的真实工具记录、成功交互及操作前后不同画面。大图可能被宿主截短，回执仅存预览前缀摘要和事件标识。工具不可用时不判通过。
- code 用于非交互交付，要求 Desktop 实际执行过成功的本地检查。操作记录只能佐证检查发生，具体覆盖看报告。主会话仍需核实每个结果。
- 在 DSH_HOME/autopilot-reviews 以独占方式记录发送尝试。版本变更可使旧回执失效，但不会重置同一会话同一 Goal 的发送额度。纠错后本地验证，报告尚未独立验收的范围。需要重新付费验收时，先核对已有 Desktop 会话，由用户单独发送“重试 Codex 验收”。
