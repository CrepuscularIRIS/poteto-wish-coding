# Poteto Wish Coding 1.0 · PTC

主会话沿用用户选定的模型。阶段名用于选择当前适用的提示。工具计数、TODO 状态或时钟本身均不启动咨询。

| 现场信号 | 提示词与执行者 | 调用与工具 |
|---|---|---|
| 用户许愿，目标含糊或遗漏关键条件 | Wish 用 5–7 补目标、术语、专家会考虑的遗漏；保留原话和独立建议分节 | 使用已配置的解释层。只读项目和公开 GitHub；小修允许空补充 |
| 已知源码位置、可通过小样验证、普通实现 | Worker 在本地验证，14–16 用于比较原型、接口归属和行为保真的迁移；1–4 用于性能、删减和不变量 | 直接执行。只有剩余偏好、业务例外或授权待定才按 10–12 问用户 |
| 未知事实会改变具体决定 | Worker 给 DS 一个问题与受影响的决定，复用已有 Wish 出处 | `autopilot_signal({kind:"lookup",source:"workspace",question,decision})`。同一请求可再次获取结果。GitHub 查询单独选择 `source:"github"` |
| 同一检查两次失败 | Worker 按 17/19 复现并验证共享前提。原因仍不清楚才给 DS | `kind:"diagnose"`，提供 check、premise，可引用两条 failures 事件 |
| 建立或实质修订原生 Goal | Goal Advisor 定义验收条件和证据，Worker 保留实现决定权 | 异步启动。恢复使用 `kind:"recover"` 并提供额外实验结果 experiment 及其对 Goal 的 consequence |
| 已有预览，需要打磨 | Polish Advisor 给一处可比较的改动 | `consult_task({entry:"improve",advisorRoute:"polish",question,images})`。仅当前 runtime-capture 或 software-preview，模型须能接收图片 |
| Goal 就绪或显式独立审查 | Reviewer 执行 17–18，读当前源码，给出可核对的发现 | `consult_task({advisorRoute:"review",scope:"general",question})`。普通非 Goal 显式审查默认 Lite。交互任务传 `acceptanceSurface:"browser"` 或 `"desktop"`。修复后传原 reviewReceipt 为 recheckOf 及已变更的 subjectPaths |

编号沿用 Leo 的整理，英文来源为 Lauren（@poteto）帖子和 pstack。阶段分配、模型分工与权限是本插件的实现。[Leo 的索引](https://x.com/double_burger_2/status/2127323678656618631) · [目标与业务例外](https://x.com/poteto/status/2123159537016533493) · [原型和迁移](https://x.com/poteto/status/2097732320606507506) · [复现与验证](https://x.com/poteto/status/2069824386283319343) · [pstack 固定版本](https://github.com/cursor/plugins/tree/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills)

## 工具权限

- DS 工作区查询只提供 read、glob、grep。GitHub 查询单独使用匿名 HTTPS，限公开搜索及仓库读取。两个工具集分别在发送给模型与实际执行时检查。Goal Advisor 使用有界轨迹，Polish Advisor 使用当前图像。两者均无需用户的 MCP 注册表。
- 独立子代理默认只获得 review_inspect。全面验收增加 review_probe。Linux 验证探针在 bubblewrap 中运行，每次只挂载已检查及显式指定的项目文件，项目只读，网络隔离；程序写在 /scratch。缺少沙箱或运行时，报告未验证。
- UI 探针另需 Xvfb、D-Bus、AT-SPI 和受信任的 computer-use-linux。浏览器路径为 /opt/google/chrome。管理员通过 acceptanceUI.binary 和 acceptanceUI.sha256 明确指定二进制；每次运行检查摘要。MCP 使用私有 stdio，独立虚拟显示、临时 HOME、无宿主桌面登录态。截图可写入 /scratch/acceptance.png（最多 512 KiB），由 attachments 服务送回审查员。
- Goal 的整体通过仍由 Worker 对照全部原始要求与证据判断。单项通过、成功启动探针、M4 的美术建议或空的审查发现都不能确认整体完成。
