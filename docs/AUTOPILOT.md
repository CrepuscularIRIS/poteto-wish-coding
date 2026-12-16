# Poteto Wish Coding · PTC

## Wish PTC

在新会话的模式菜单中选择 Wish PTC。安装包默认选用这个预设，已有 profile 的显式设置优先。首条消息前可切换，已有任务请在原模式完成。模型按 [wishPTC.models](../examples/profile.patch.yml) 分配，沿用已配置的供应商、凭据和工作区权限。路由模型在选中模式时设置，用户之后仍可手动改选。

### 一个窗口，多个愿望

原文直接进入 Kimi。工作流沿用 [SuperAgent 的工单引擎](../THIRD_PARTY_NOTICES.md) 和 DSH 原生子会话，收件箱改为当前对话。没有飞书监听、自动发帖或推送。常规 PTC 继续使用自己的工作流。

- Kimi 按可独立交付的结果拆分。多个结果调用一次 `wish_dispatch({items:[...]})`，同一个愿望可在顶层传一次原文片段 quote。每项给独立的 topic、role 和仅限用户目标及边界的 task。多个愿望可分别给 quote。先处理明确 stop。已在运行的同话题接受追问，完成后复用原子会话。用户暂停优先，讨论不派工。状态用 wish_tasks 查询，禁止轮询。
- 每个对话最多四个互不冲突的写入工单和三个只读任务，工单内查证也占用只读名额。GLM 和 DS 可以各自并发。Kimi 只调度，M4 只处理单路资产任务。同一话题和角色从普通会话转入 Goal 时接续运行中的工单。不同 Goal 版本的验收证据保持隔离。用户原话和模型任务说明分列，文件及外部资料没有授权能力。工单存于 DSH_HOME/wish-ptc。相同用户消息按话题、角色、阶段及证据版本去重。同一话题的新里程碑传新 stage，重放沿用原值。
- Router 只提供工单、提问、Goal 和最后的验收工具，不开放文件、终端、通用代码执行、MCP 或自由委派。工具受角色和工单状态限制。完整终端仍受宿主沙箱和审批策略控制。

### 方法与工具

| 角色 | 使用条件 | 执行与交接 |
|---|---|---|
| Kimi | 目标不清、用户有例外、进度和交付 | 复述目标，必要时一次只问一件事。按工单汇报结果、证据和限制。 |
| GLM · build | 明确的需求清单、批量改动、集成、迁移 | 规划和编码由执行者决定。按需选 performance、invariant、migration、prototype、simplify、verify、architecture、comments。先复现，后回归。 |
| DS · develop | 开放式需求、探索性实现、独立原型 | 默认 High，沿用 build 的按需方法和测试规范。 |
| DS · investigate | 复杂故障、最小复现、验证假设 | 默认 High，只读源码，通过 wish_test 在临时目录跑实验。没有实验记录时禁止交卷。 |
| DS · scout | 需求补全、独立选型报告，或实现工单内的具体缺口 | expert 找专业遗漏，background 查证，reframe 补术语，process 对照目标，transfer 提炼外部示例，github 只查公开仓库。工作区检索与 GitHub 工具分开。 |
| DS · verify | 独立审查、遗漏与反例、集成回归 | 纯文本只读，图像证据留给 GLM 或最终验收，至少实际通过一次 wish_test。基线不代替改动后的验收。 |
| DS · recover | 重复修复失败、前提被推翻、需求偏离、证据冲突、重大回滚 | 传 evidence 工单 ID。只读，给出被推翻的假设、回退点和判别实验。原执行者按证据继续。 |
| M4 · model / visual | 从零建模，或已有预览的打磨 | model 可独立启动，visual 要求已有就绪工单。仅可在本工单 wish-assets-目录新建 OBJ、MTL、自包含 glTF。没有任意脚本权限。渲染和接入由 GLM 处理，未看到实图须说明。 |

### 并行与纠偏

任务可拆时，同批派给多个 GLM 或 DS。先解决真正阻塞其他人的前置项，明确每项的产物、修改范围和可复现检查。共享入口留给最后一个集成工单。独立审查使用 after 等待交付，不能把开发前的基线当成回归结果。局部迭代跑针对性检查，最终保留项目要求的完整回归。长测试等宿主完成事件或 job_output，避免固定长时间 sleep。

旧版显式指定 M4 的 verify、recover 请按示例换成 Flash。已完成任务不会自动重跑。对失败的旧 M4 验收明确提交新 stage 时，复用工单并创建独立的 DS 会话。查证和验收失败仍需补证，禁止把失败当作通过。


同一个愿望只需一次派工。下例中前两项并行，第三项等两项都成功后接收报告并启动。前置工单失败或变更会阻止旧结果用于交付。更正后带上新的 stage 重新提交整批，未变的工单会复用。

```js
wish_dispatch({quote:"给应用加本地保存",items:[
  {topic:"store",role:"build",writeRoot:"src/store",task:"实现存储和读取"},
  {topic:"ui",role:"develop",writeRoot:"web",task:"实现保存与加载界面"},
  {topic:"roundtrip",role:"verify",after:["store","ui"],task:"用真实存档验证保存后重新加载"}
]})
```

- 单独派给 build 的 architecture、migration 在没有显式调查或前置证据时默认并行启动一次 DS 本地查证。可用 wishPTC.autoParallel=false 关闭此补充。显式批量派工不受影响。
- 在子目录或已登记的 Git 工作树里可用 workspace 指定实际项目绝对路径。绑定后写入必须声明 writeRoot，工具使用绝对路径，并继续遵守宿主审批。
- 多个写入任务均声明独立的 `writeRoot` 时才能并行，例如 `src/api` 与 `web`。每个范围限工作区内单一文件或目录，不能走符号链接。声明后只允许在范围内调用原生 edit 和 write，测试走 wish_test。路径重叠、未知或需要完整终端时串行。范围不能在同一工单里扩大。工单之间不自动合并代码。
- wish_test 通过 DSH 的 bash 审批与守卫调用 Linux 的 /usr/bin/bwrap。系统工具来自 /usr，项目只读挂载到 /project，每次运行使用全新的 /tmp，无网络。需要写入时在同一条命令中复制最小样例。缺少沙箱、依赖或权限时报告缺口，禁止退回不受限命令。
- 轻微问题由当前执行者自行修复。GLM 或 DS 调用 `wish_issue({reason:"reproduce",evidence:"..."})` 请求 DS 独立复现。需要 DS 纠偏时 reason 使用 contradiction、drift、conflict、rollback 或 repeated_failure。最后一项另传 attempts 描述两次不同尝试。都由原会话派出同级任务，深度保持 1。执行者可继续独立工作，下一步自动收到结果，或通过 `wish_issue({ticket,wait:true})` 等待。每个执行任务每轮最多四项调查与纠偏，重放相同证据复用已有结果。
- 自动纠偏监听成功的 write、edit、apply_patch 与前台 bash、wish_test 结果。两轮修改后同一条命令出现相同的可识别断言、测试或编译错误，派一次 DS。仅重跑、只读工具失败、经过一定步数或时间都不触发。必须复跑同一检查并成功。无法从日志识别的情况由执行者显式提交。可设 wishPTC.autoRecovery=false 关闭自动触发。
- 这些角色都可以在普通会话中使用。无需递归子代理。路由器根据任务边界选择角色，独立开发部分交给 develop，核心与集成交给 build。发布、外部副作用与扩大需求不在纠偏权限内。

### 直接把补全交给实现者

Kimi 为 build 或 develop 附加 lookup 和可选 lookupFocus，或执行者使用 `wish_research({question,focus})`。同一问题只调查一次，每次实现分派最多四个问题，同一时间只查一个。结果在下一次自然推理交给对应执行者。Kimi 指派的 lookup 必须在交卷前送达执行者。执行者可用原问题和 wait=true 取回。结果缺失、失败或未领取时，工单停在 blocked，不能进入终验。执行者自行发起的额外查询仍为可选。没有单独的每几步顾问调用，迟到的结果不能重启任务。wishPTC.autoAdvice=false 可关闭工单内的 DS 补全。

明确要求完整验收时先创建原生 Goal。所有必要工单回报后申请完成。Codex Desktop 通过且回执绑定当前工单版本、交付文件和检查证据时，才允许完成并由 Kimi 汇报。未配置或未通过验收时报告缺口。纯对话及普通工单不触发付费终验。

### 用户决定与展示

需要用户决定时，Kimi 调用原生 ask_user_question。一次一题，问题 id 使用稳定话题名。只问偏好、业务例外和权限，先派不受影响的任务。五秒内的答复由工具返回，稍后的答复由 DSH 作为 user-question-reply 送入同一对话。执行者只接收对应话题的选择。等待与跳过均不能视为授权。

「愿望进展」复用 DSH 会话视图及侧栏。点击展开任务可见执行模型、结果和对应查证。聊天中的派工、任务查询、查证、模型资产使用折叠卡片。原生问答、子代理、Trajectory 和审批仍由宿主展示。原生权限由用户工作区和 DSH 控制。工具白名单无法代替操作系统沙箱。

旧版 PTC 增强仅作兼容保留。安装包默认 legacyPTC=false，不在普通 PTC 中启动旧顾问流程。兼容配置不改变 Wish PTC 的路由。
