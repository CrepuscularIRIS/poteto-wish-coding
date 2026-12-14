# Poteto Wish Coding · PTC

## Wish PTC

在新会话的模式菜单中选择 Wish PTC。插件注册独立预设，保留原有默认模式。首条消息前可切换，已有任务请在原模式完成。模型按 [wishPTC.models](../examples/profile.patch.yml) 分配，沿用已配置的供应商、凭据和工作区权限。路由模型在选中模式时设置，用户之后仍可手动改选。

直接发送原话。无需提前补写意图包，也没有定时顾问。Kimi 直接回答简单问题，重要歧义先复述目标。可查证的问题交 Flash，只把偏好和授权问题交给用户。派工复用 PTC 的 run_code 和原生子会话。

### Flash 自动补全

原话先进入会话。Flash 通过 scout 模型槽位异步读取有限的文字摘要和适用的领域卡片。自动补全不能调用工具，不占子代理名额。需要读文件或查网页时，Kimi 仍可单独派 Scout。

| 触发事件 | Flash 的任务 |
|---|---|
| 新的开发需求或新 Goal | 指出可能改变结果的一个隐含要求和验证方式。短句判断不明时，以实际 build 工作作为补充信号。 |
| 主会话或执行子会话有新 TODO 进入进行中 | 只补充当前事项的专业细节。相同的进行中事项集合只触发一次。 |
| 同一执行者的同一条命令在同一目录再次失败 | 针对共同假设给一个小实验。成功会撤销未送达的相应诊断。命令只在本地计算摘要，原始输出不发送。 |
| 首次成功写入可识别成品，或实现工单报告成品文件名 | 根据任务和文件名给出一项用户视角的检查建议。Flash 没有看图，也不能签发验收。 |

每个会话同时最多一个自动请求。排队时同类事件保留最新一条，优先排错。没有增量价值时返回 on_track。结果搭下一次正常的 Kimi 推理送达，Kimi 决定是否转给执行者。不会额外唤醒会话、等待 Flash 或调用终审。切换需求、暂停或修改 Goal、任务结束时丢弃失效建议。已过时的阶段建议不会注入。没有下一步时，结果可能仅在日志中可见。

可将 wishPTC.autoAdvice 设为 false 单独关闭自动补全。它也遵循 metaSupervisor、插件启用范围、辅助和顾问开关。读取领域卡片还要求 readTools。常规 PTC 保留自己的触发规则。

### 原生派工

| 任务 | 执行与提示 |
|---|---|
| 查原始资料、补足专业盲点 | scout 使用 Flash，按需选择 background、reframe 或 process。只可读取、检索、获取网页及记待办，禁用终端、写文件、再派工。 |
| 实现和本地验证 | build 使用 GLM。先复现故障，保留必要的约束说明。按任务附加 performance、invariant、migration、prototype、simplify、verify 中的一条。 |
| 有证据表明原方案走不通 | recover 使用 M4，要求同一 Goal 版本下已回报的实现工单。先验共同前提，再修复。 |
| 已有预览需要打磨 | visual 使用 M4，要求已完成的实现工单。先查看预览，按同一视角比较修改前后。预览内容由模型查验，工单本身不能证明观感有改善。 |
| 整个 Goal 完成 | Kimi 等待工单结束，核对原话和证据，再申请完成。沿用下文 Codex Desktop 一次验收规则。 |

提示词采用 [Lauren 的公开方法](https://github.com/cursor/plugins/tree/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills) 的短摘和适配说明。角色和任务决定附加内容。插件不根据步数重复注入，也不把所有方法发给每个 Worker。

插件复用 [SuperAgent 核心](../THIRD_PARTY_NOTICES.md)，本地会话代替外部收件箱。Kimi 的 wish_dispatch 决定受理和分派，Engine 保存触发、线程、工单与报告。这里不启动飞书、GitHub 监听或外部发信服务。每个主会话最多并行一个写入任务和两个调查任务，独立主会话之间没有文件锁。可写 Worker 具有宿主授予的终端权限，提示词约束不能替代系统沙箱。

同一 Goal 版本、角色和 topic 的后续请求可复用已完成的子会话。Worker 回报后宿主唤醒主会话。wish_tasks 用于恢复时查询或停止过时任务，无须轮询。工单含原始文本、派工和报告，按主会话写入 DSH_HOME/wish-ptc，文件权限 0600。进程异常退出后先核对工单和子会话，缺少回报时不自动重发。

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
