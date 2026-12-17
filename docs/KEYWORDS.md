# Poteto 许愿方法索引

对应 [Leo 的清单](https://x.com/double_burger_2/status/2127323678656618631)，共 22 条编号及两条补充。[运行时原文库](../po06/lib/poteto.json) 保留英文短摘、链接、适用条件与角色。Kimi 按工作类型选用，内部措辞不直接展示给用户。

develop 沿用 build 的执行规则和按需选中的方法。investigate 和 verify 默认仅取第 17、18 条。第 19 条用于复现和纠偏。每条的 steps 是为当前插件编写的操作要求，quote 保留英文短摘。

下表的英文栏为原始短摘。触发逻辑、权限、M4 建模和 Desktop 验收属于本项目的实现。标注「相关」的三项仅确认相应片段，不能据此将泛化用法、整套审查模板或允许异议的要求归为作者原句。

| 编号 | 用途 | 角色与场景 | 英文短摘及来源 |
| --- | --- | --- | --- |
| 1 | 性能 | build / performance | [make this 100x faster](https://x.com/poteto/status/2126754224843473374) |
| 2 | 删减 | build / simplify | [delete half the codebase without breaking anything](https://x.com/poteto/status/2126754224843473374) |
| 3 | 防复发 | build / invariant | [into a property test](https://x.com/poteto/status/2126754224843473374) |
| 4 | 隐藏约束 | build / invariant | [find all implicit invariants](https://x.com/poteto/status/2126754224843473374) |
| 5 | 复述愿望 | router | [restate in your own words what you think my goals are and what the problem i'm trying to solve is](https://x.com/poteto/status/2104744961904394699) |
| 6 | 帮用户说准需求 | scout / reframe | [Teach the operator the expert words for what they are building.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/reframe/SKILL.md#L7) |
| 7 | 专家会补什么 | scout | [Say what a top professional in this field would do here that I'm not asking for.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/sharpen/SKILL.md#L9) |
| 8 | 说人话 | router | [Restate your last message. Stop using jargon and speak coherently.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/bro/SKILL.md#L7) |
| 9 | 接回长会话 | router | [catch me up on everything since my last message](https://x.com/poteto/status/2109024196760305861) |
| 10 | 说清自动化目标 | router | [interview me](https://x.com/poteto/status/2123159537016533493) |
| 11 | 交接旧流程 | router | [restate what you think my goal](https://x.com/poteto/status/2123159537016533493) |
| 12 | 挖出例外 | router | [Ask one question at a time](https://x.com/poteto/status/2123159537016533493) |
| 13 | 复查流程 | scout / process | [Review our process against my original goal](https://x.com/poteto/status/2123159537016533493) |
| 13+ | 把外部经验用于自己的工作（相关） | scout / transfer | [copy this post/link and give it to your @bot or agent!](https://x.com/poteto/status/2111133080526495985) |
| 14 | 原型选型 | build / prototype | [prototype a few options for the new dropdown menu](https://x.com/poteto/status/2097732320606507506) |
| 15 | 跨模块骨架 | build / architecture | [each piece of state has one owner](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/architect/SKILL.md#L11) |
| 16 | 迁移行为保真 | build / migration | [break the migration into small, verifiable PRs](https://x.com/poteto/status/2097732320606507506) |
| 16+ | 追溯设计原因 | scout / background | [Cite what the authors wrote, mark your own inferences as inferences](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/why/SKILL.md#L9) |
| 17 | 复现再修 | build | [reproduce the bug before touching the code](https://x.com/poteto/status/2069824386283319343) |
| 18 | 以实证审查（相关） | build / verify | [Write a script or test that runs the real code, run it, and paste what happened.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/blast-radius/SKILL.md#L37) |
| 19 | 两次同路失败 | build | [Test it before the next fix.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/principle-attack-the-premise/SKILL.md#L12) |
| 20 | 重复问题变硬检查 | build | [Prove each check fails on a real past mistake.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/correct/SKILL.md#L3) |
| 21 | 清理无效注释 | build / comments | [ban and delete most if not all code comments!](https://x.com/poteto/status/2110149626133438732) |
| 22 | 去套话、允许异议（相关） | router | [Cut a sentence that could appear unchanged in another project's docs.](https://github.com/cursor/plugins/blob/8b41f6814e682e6c9614ab8537724a0dc72bdc3a/harness/pstack/claude-code/skills/unslop/SKILL.md#L34) |
