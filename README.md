# Poteto Wish Coding · DSH 许愿式开发

[English guide](README.en.md) · [触发协议](docs/KEYWORDS.md)

本模板由 CrepuscularIRIS 独立维护，工作流参考 Lauren（@poteto）的公开开发方法与 Leo 的整理。

基于 [Wish Specializer](https://github.com/WestFox-AwA/dsh-wish-specializer) 的 BSD-3-Clause 开源实现，在 **DSH 原生 PTC Mode** 内提供发送前意图补全、异步专业提议、长程 Goal 校准及独立终审。不需要新模式，不改写用户原话，也不切换主会话模型。

## PTC 分工

| 角色示例 | 触发条件 | 交付 |
|---|---|---|
| DeepSeek Flash | Wish 发送前补全。执行中遇到影响方案的事实缺口，或同一检查两次失败且局部原因未明 | 异步给 GLM 出处或区分原因的实验 |
| GLM | 主会话持续执行 | 查已知文件、做原型、编码、复现和回归；只有业务偏好、例外或授权需要用户决定时发问 |
| K3.1 Pro | 原生 Goal 建立、目标实质修订，或新实验证据推翻 Goal 的关键前提 | 验收条件，或应回到哪一步以及怎样验证 |
| MiniMax-M4 | 已有可读取的页面截图或渲染帧，并明确进入打磨 | 给出一项可同视角比较的改进，由 GLM 实施 |
| GPT-6.2 Sol | Goal 就绪，或用户明确要求独立验收 | 独立读取源码，全面验收可编写并执行程序；交互验收在私有虚拟桌面运行 |

[触发条件、提示词出处与权限](docs/AUTOPILOT.md)

### 调用可视化

会话顶部 **Wish 顾问** 标签（与对话、轨迹等并列），或右侧栏的同名入口，按 Wish、专业顾问、长程顾问、成品打磨、独立审查筛选，查看每个调用的耗时、状态、建议、读取的知识卡及审查问题。窄窗口在更多会话视图菜单中查找。主对话也会显示后台 Advisor 折叠卡：紧跟实际触发的原生工具行；默认预览建议主题，展开优先显示 Advisor response，Request 单独折叠；随原生 Think 折叠。展开 Request 可检查实际发送的 System Prompt、任务/Goal 上下文、Lens、知识卡原文与指纹；回复旁显示投递状态。详情按需加载，不增加模型调用。已投递（Queued for Worker）是历史投递记录，不是待执行队列；过期建议会在下一次常规顾问调用时重新评估。

### 没有领域卡片也能工作

默认加载内置 [通用领域提示](po06/lenses/generic.md)，让专业顾问自行召回领域范式、决策维度、反例与评价标准。它可以提出候选领域索引，供本任务复用；草稿不会自动变成已审核知识。

有自有领域库时，可显式导入 Markdown 卡片清单并绑定项目根目录。只在该项目中按当前任务匹配、最多读取两份原文，附文件指纹。其它项目仍使用通用提示。见 [领域知识库接口](po06/META-SUPERVISOR.md)。本仓库不包含任何个人知识库、私有项目或凭据。

## 安装

要求：支持 PTC、bundle patch、独立 subagent 和会话 View 的 DSH 版本；构建建议 Node.js 22+。先用独立 profile 试用。

    git clone https://github.com/CrepuscularIRIS/poteto-wish-coding.git
    cd poteto-wish-coding
    npm pack --ignore-scripts --silent

在 DSH Desktop 的插件管理器中安装命令输出的 .tgz 文件，并将该 bundle 加入 Desktop profile。

重启 DSH Desktop，选择原生 PTC Mode，启用许愿特化、顾问与只读工具。包名保留 @dsh-external/dsh-wish-specializer 以兼容已有 bundle；不可与原版同装在同一 profile。PTC 默认加载按任务拆分的短规则。

## 模型配置

模型是可配置的 provider/model 角色，不依赖 LiteLLM 或特定账号。专项角色缺少配置时返回不可用；普通直接咨询可沿用主会话模型。发送前解释层由 Options / interpreter 单独控制。角色 advisor、investigate、polish、review 可自由替换 provider/model；worker 槽只用于旧阶段兼容，主会话始终由 DSH 当前选中模型负责。可选 workerRecovery 仅为有已知输出截断问题的模型启用，不绑定厂商。将 [示例配置](examples/profile.patch.yml) 的 config 合并到实际生效的 bundle entry/profile patch，替换为本机真实 provider/model ID，不要重复插入同名 entry。metaSupervisor: false 可关闭后台提议；旧阶段核验默认关闭，只有显式 legacyStageReviews: true 才可用。

后台事实查询和证据驱动的恢复使用 autopilot_signal。终审使用 consult_task 的 review 路由。

## 开发和验证

    npm test
    npm run pack:check

测试验证程序行为与接线，不等同于真实模型质量。Windows Shell 需要本机 Bash/Git for Windows/MSYS2；本 fork 不分发运行时二进制。完整规则见 [Advisor](po06/ADVISOR.md)、[关键词](docs/KEYWORDS.md) 和 [方法论](po06/playbooks/)。

BSD-3-Clause，保留原作者版权。Ponytail/Superpowers 摘录按 MIT 保留出处与许可，见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
