# Poteto Wish Coding · PTC

## Wish PTC

在新会话的模式菜单中选择 Wish PTC。安装包默认选用这个预设，已有 profile 的显式设置优先。首条消息前可切换，已有任务请在原模式完成。模型按 [wishPTC.models](../examples/profile.patch.yml) 分配，沿用已配置的供应商、凭据和工作区权限。路由模型在选中模式时设置，用户之后仍可手动改选。

### 一个窗口，多个愿望

原文直接进入 Kimi。工作流沿用 [SuperAgent 的工单引擎](../THIRD_PARTY_NOTICES.md) 和 DSH 原生子会话，收件箱改为当前对话。没有飞书监听、自动发帖或推送。常规 PTC 继续使用自己的工作流。

- Kimi 按可独立交付的结果拆分。多个结果调用一次 `wish_dispatch({items:[...]})`，每项给稳定的 topic、role、原文片段 quote 和仅限用户目标及边界的 task。先处理明确 stop。已在运行的同话题接受追问，完成后复用原子会话。用户暂停优先，讨论不派工。状态用 wish_tasks 查询，禁止轮询。
- 每个对话最多一个写入型任务和两个独立只读任务并发。目录共享，工单间不会自动合并代码。用户原话和模型任务说明分列，文件及外部资料没有授权能力。工单存于 DSH_HOME/wish-ptc。重复输入按话题、用户消息及证据去重。
- Router 只提供工单、提问、Goal 和最后的验收工具，不开放文件、终端、通用代码执行、MCP 或自由委派。工具受角色和工单状态限制。GLM 的终端仍使用宿主自身的沙箱和审批策略。

### 方法与工具

| 角色 | 使用条件 | 执行与交接 |
|---|---|---|
| Kimi | 目标不清、用户有例外、进度和交付 | 复述目标，必要时一次只问一件事。按工单汇报结果、证据和限制。 |
| GLM · build | 开发、迁移、排错 | 规划和编码由执行者决定。按需选 performance、invariant、migration、prototype、simplify、verify、architecture、comments。先复现，后回归。 |
| DS · scout | 独立选型报告，或 GLM 工单内的具体缺口 | expert 找专业遗漏，background 查证，reframe 补术语，process 对照目标，transfer 提炼外部示例，github 只查公开仓库。工作区检索与 GitHub 工具分开。 |
| M4 · recover | 实现工单的证据显示长程目标偏离 | 传 evidence 工单 ID。只读，给出被推翻的假设、回退点和判别实验。GLM 按证据继续。 |
| M4 · model / visual | 从零建模，或已有预览的打磨 | model 可独立启动，visual 要求已有就绪工单。仅可在本工单 wish-assets-目录新建 OBJ、MTL、自包含 glTF。没有任意脚本权限。渲染和接入由 GLM 处理，未看到实图须说明。 |

### 直接把补全交给实现者

Kimi 为 build 附加 lookup 和可选 lookupFocus，或 GLM 使用 `wish_research({question,focus})`。同一问题只调查一次，每次实现分派最多四个问题，同一时间只查一个。结果在下一次自然推理交给对应 GLM。Kimi 指派的 lookup 必须在交卷前送达 GLM。GLM 可用原问题和 wait=true 取回。结果缺失、失败或未领取时，工单停在 blocked，不能进入终验。GLM 自行发起的额外查询仍为可选。没有单独的每几步顾问调用，迟到的结果不能重启任务。wishPTC.autoAdvice=false 可关闭工单内的 DS 补全。

明确要求完整验收时先创建原生 Goal。所有必要工单回报后申请完成。Codex Desktop 通过且回执绑定当前工单版本、交付文件和检查证据时，才允许完成并由 Kimi 汇报。未配置或未通过验收时报告缺口。纯对话及普通工单不触发付费终验。

### 用户决定与展示

需要用户决定时，Kimi 调用原生 ask_user_question。一次一题，问题 id 使用稳定话题名。只问偏好、业务例外和权限，先派不受影响的任务。五秒内的答复由工具返回，稍后的答复由 DSH 作为 user-question-reply 送入同一对话。执行者只接收对应话题的选择。等待与跳过均不能视为授权。

「愿望进展」复用 DSH 会话视图及侧栏。点击展开任务可见执行模型、结果和对应查证。聊天中的派工、任务查询、查证、模型资产使用折叠卡片。原生问答、子代理、Trajectory 和审批仍由宿主展示。原生权限由用户工作区和 DSH 控制。工具白名单无法代替操作系统沙箱。

旧版 PTC 增强仅作兼容保留。安装包默认 legacyPTC=false，不在普通 PTC 中启动旧顾问流程。兼容配置不改变 Wish PTC 的路由。
