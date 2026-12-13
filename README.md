# Poteto Wish Coding

在 DSH 的 **PTC Mode** 里，用自己的话描述想要的结果。Wish 保留原话，另列可能漏掉的要求。主模型负责实现和测试，只在需要查事实、排错、打磨成品或独立验收时请顾问介入。

| 遇到什么情况 | 谁来做 |
| --- | --- |
| 目标含糊，或缺少会影响结果的条件 | DS 补充需求。能查到的背景先查，偏好和授权才问用户。 |
| 需求已清楚 | GLM 读代码、做原型、实现并验证。 |
| 多项计划进入新事项、某项事实会改变方案，或同一检查重复失败 | DS 异步查出处，或建议一个能区分原因的小测试。 |
| 跨模块、多阶段 Goal，或实验推翻了原计划 | K3.1 Pro 明确验收条件，或指出需要退回哪一步。 |
| 已有可查看的页面或渲染图，需要打磨 | M4 对当前预览提出一项可前后比较的修改。 |
| 交互 Goal 交接审查或完成界面待办 | 已启用 Linux Computer Use 时，后台执行一次关键路径验收。新界面证据可触发后续验收，与终审分开记录。 |
| Goal 准备交付，或用户要求独立审查 | Codex Desktop 在对应项目打开 GPT-6.3 Astra Medium 验收会话。DSH 回传源码和隔离测试结果，交互验收还需操作回执和前后截图。 |

## 安装

克隆仓库，用 Node.js 22 或更新版本运行 `npm pack --ignore-scripts`。在 DSH Desktop 安装输出的 `.tgz`，启用 bundle，选择 PTC。模型名称可在 profile 中替换。打开「Wish 顾问」可查看调用原因、回复和使用的预览。[模型配置示例](examples/profile.patch.yml)

本模板由 CrepuscularIRIS 独立维护，开发方法参考 Lauren（@poteto）的公开帖子和 Leo 的整理。运行 `npm test` 验证插件。[方法来源与工具权限](docs/AUTOPILOT.md) · [触发条件](docs/KEYWORDS.md) · [许可证](LICENSE)
