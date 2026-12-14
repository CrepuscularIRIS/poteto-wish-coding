# Poteto Wish Coding

新建 DSH 会话时可选 **Wish PTC**。你直接和 Kimi 对话，原话直发。Flash 在后台补充需求和阶段建议。需要查证时另派只读 Scout，需要动手才派 GLM。有前序工作证据时才可交给 M4。任务通过 DSH 原生子会话执行，同话题可以接着做。[调度、提示词与权限](docs/AUTOPILOT.md#wish-ptc)

默认关闭输入栏的旧 Options 面板和发送拦截。顾问时间线和「Wish 顾问」视图保留。

## 常规 PTC

在 DSH 的 **PTC Mode** 里，用自己的话描述想要的结果。Wish 保留原话，另列可能漏掉的要求。主模型负责实现和测试，只在需要查事实、排错、打磨成品或独立验收时请顾问介入。

| 遇到什么情况 | 谁来做 |
| --- | --- |
| 目标含糊，或缺少会影响结果的条件 | DS 补充需求。能查到的背景先查，偏好和授权才问用户。 |
| 需求已清楚 | GLM 读代码、做原型、实现并验证。 |
| 多项计划进入新事项、某项事实会改变方案，或同一检查重复失败 | DS 异步查出处，或建议一个能区分原因的小测试。 |
| 跨模块、多阶段 Goal，或实验推翻了原计划 | K3.1 Pro 给出里程碑，纠偏可单独指定 M4。 |
| 已有可查看的页面或渲染图，需要打磨 | M4 对当前预览提出一项可前后比较的修改。 |
| 普通审查、TODO 完成、阶段交接、Goal 续轮 | GLM 本地检查变更、运行相关测试并记录结果。插件拦截常规审查子代理的派发和唤醒。 |
| PTC 主会话请求关闭整个 Goal | Codex Desktop 在对应项目打开 GPT-6.3 Astra Medium 验收会话。只发一条自然语言委托。Astra 自行查验，网页和原生应用分别需要对应工具的交互证据。 |

配置 Codex Desktop 后，同一会话的同一 Goal 自动委托至多一次。暂停、改版、返工都不自动再发。缺少证据时保留未验证状态。

## 安装

克隆仓库，用 Node.js 22 或更新版本运行 `npm pack --ignore-scripts`。在 DSH Desktop 安装输出的 `.tgz`，启用 bundle，在首条消息前选择 Wish PTC 或 PTC。模型名称可在 profile 中替换。打开「Wish 顾问」可查看调用原因、回复和使用的预览。[模型配置示例](examples/profile.patch.yml)

本模板由 CrepuscularIRIS 独立维护，开发方法参考 Lauren（@poteto）的公开帖子和 Leo 的整理。运行 `npm test` 验证插件。[方法来源与工具权限](docs/AUTOPILOT.md) · [触发条件](docs/KEYWORDS.md) · [许可证](LICENSE)
