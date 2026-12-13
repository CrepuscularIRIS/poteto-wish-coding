# Poteto Wish Coding · PTC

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
- DSH 向审查员默认提供 review_inspect。全面验收增加 review_probe。Linux 验证探针在 bubblewrap 中运行，每次只挂载已检查及显式指定的项目文件，项目只读，网络隔离；程序写在 /scratch。缺少沙箱或运行时，报告未验证。
- UI 探针另需 Xvfb、D-Bus、AT-SPI 和受信任的 computer-use-linux。浏览器路径为 /opt/google/chrome。管理员通过 acceptanceUI.binary 和 acceptanceUI.sha256 明确指定二进制；每次运行检查摘要。MCP 使用私有 stdio，独立虚拟显示、临时 HOME、无宿主桌面登录态。浏览器探针可写入 /scratch/acceptance.png。浏览器和桌面交互验收需要由宿主执行真实操作，单张截图不足以通过。
- Goal 的整体通过仍由 Worker 对照全部原始要求与证据判断。单项通过、成功启动探针、M4 的美术建议或空的审查发现都不能确认整体完成。

## 桌面交互验收

1. 在 Goal 中写清目标窗口、预期操作和操作后能看到的结果。仅在完整 Goal 收尾且宿主要求终审时，主会话调用 `consult_task({advisorRoute:"review",scope:"general",acceptanceSurface:"desktop",question})`，提供可在离线环境启动的项目文件和必要的启动说明。
2. 独立审查员用 `review_inspect` 读取源码及说明。长选区会返回 `resumeRead`，按该参数补读。只有同一文件版本连续覆盖请求的行，才能消除截断提示。
3. 审查员用 `review_probe` 的 `inputs` 指定依赖，`script` 在隔离桌面启动程序并等待控件就绪。每次探针可指定一个 `uiAction`，如 `{"appName":"Example","tool":"click","arguments":{"name":"Continue","role":"push button"}}`。另支持 `press_key` 和 `type_text`。
4. 宿主通过 Computer Use 执行操作并保存前后两张 PNG（每张最多 512 KiB）。审查员对照界面变化，在验收项中引用成功的 `probe:` 回执。缺少操作、截图或证据关联时保持未完成。
5. 已有实际操作证据但报告不完整时，同一版本允许一次显式证据复核。传入原 `recheckOf` 和 `subjectPaths`。后续代码修复需提供变更文件。Linux 隔离桌面结果仅覆盖本次验证的环境和交互。

## 过程审查与结束条件

主会话查看 PR 的实际差异，运行针对本次改动的测试，记录观察结果。提交日志、更新证据或处理返修时，复用已有证据，只验证变化。PTC 根据子代理名、任务说明和开头的角色指令识别常规复核，拦截 subagent、subagent_fork 和 send_message 中的审查委派。正常实现和资料查询保留。

原生 Goal 暂停、清除、阻塞、完成或被替换时，插件通过父会话请求中断本段 Goal 创建、仍在运行的直属审查子代理。普通续轮不打断在途工作。若 Goal 已停，单独到达的审查中断通知不会唤醒主模型重派任务。历史记录保留。已交给外部 Desktop 执行的一轮可能自行结束，后续证据发送前会再核对当前目标。

## Codex Desktop 验收

在 Linux 上打开 Codex Desktop，登录并添加工作目录所在项目。配置示例见 [profile](../examples/profile.patch.yml)。启用 `codexReview` 后，独立审查通过 Desktop 自带的 App Server 和 codex_app 工具创建当前项目下的 GPT-6.3 Astra Medium 会话。要求本机版本提供 list_projects、wait_threads 和 send_message_to_thread。按真实目录选最深的本地项目，找不到或连接失败时返回未完成。未配置时兼容原有 advisorModels.review。

一次验收使用一个会话。Astra 最多分四批提出读取与测试请求，DSH 校验路径并隔离执行，将证据发回同一会话。预览图使用临时文件，结束后清理。验收回执保存 Codex 会话 ID、项目 ID 和源码及探针输入的 SHA-256。版本变化后须重新核验。普通实现由主模型本地检查。

省略 codexReview.approvalMode 时通过 create_thread 沿用 Desktop 默认权限。设置为 `approve-for-me` 时，插件在匹配的本地项目根目录新建空会话，指定 `:workspace`、`on-request` 和 `auto_review`，检查启用结果并释放写入锁。Desktop 负责发送第一条验收任务及所有后续证据。首轮结束后通过 move_thread_to_project 关联项目。该模式需要支持上述设置的 App Server。权限不匹配时返回错误，不自动扩大权限。既有会话及全局配置保持不变。

审批方式只影响新建验收会话的审批流程。提示要求只读，DSH 的沙箱只约束经 review_probe 运行的程序。内置浏览器能力随宿主而异，单独的浏览器回复不能替代 DSH 的交互回执。中途取消会终止本地桥接，已提交的 Desktop 回合可能继续结束，不会自动关掉 Goal。

### 仅在整个 Goal 收尾时验收

PTC 主会话先完成工作并核对原始目标，读取 get_goal 返回的 goal_id 与 revision，再调用 update_goal(action="complete")。缺少当前版本的合格回执时，宿主暂缓关闭，并提示调用一次 consult_task 的 review 路由。该许可在同一会话、同一轮和同一版 Goal 内有效。普通审查、完成 TODO、子代理交接、暂停、阻塞、自动续轮、插件重载均不会启动 Codex。旧 uiCheckpoints 设置不再生效。

终审回执保存在 DSH_HOME/autopilot-reviews。再次提交关闭时复用仍有效的通过回执。发现问题由 Worker 返工，再次提交关闭后按宿主提示做定向复核。旧阶段回执不能关闭 Goal。

交互验收使用 uiAction 或 uiActions（同一实例 1–4 步），要求控件响应、画面变化、Desktop 查看完整截图并在判据中引用探针。可用 codexReview.launchHints 按 root 绝对路径和 surface 精确匹配 instructions，提供启动示例，不限定验收范围。不要写入账号、密钥或个人数据。

### 避免重复调用

同一 PTC 会话、同一 Goal ID、版本及目标内容下，首次发送和定向复核各有一次额度。Astra 可以在同一验收会话内分批索取证据。复核必须引用当前回执、提供变化的文件，或满足已有的交互证据补核条件。切换验收界面、重复请求关闭、重载插件均不重置额度。

在发出首条任务前，插件以独占方式在 autopilot-reviews 写入 .attempt 记录。断线或丢失回执时先在 Desktop 核对会话，缺证据不能判通过。如确需重新发送，用户在同一会话单独输入「重试 Codex 验收」。仍须由主会话按正常关闭流程发起请求，每条明确授权只允许再试一次。
