# DS Bot 开发团队

打开项目群，直接发送需求。默认只有管理员 Lead 接收普通消息。想单独找成员时再点名。群的工作目录指向项目，私聊默认使用团队工作区。同项目的后续需求沿用同一群。

## 模型与成员

| 成员 | 默认模型 | 专长 |
| --- | --- | --- |
| Lead、Scout、Verify | DeepSeek Flash | 文本需求理解、资料查证、探索和独立复核 |
| Plan | K3.1 Pro | 长程规划、架构取舍和恢复方案，支持图片 |
| Build | GLM 5.4 | 基础设施、明确需求的实现、批量修改和测试，支持图片 |
| Expert | MiniMax M4 | 疑难问题、方案纠偏、创意和视觉打磨，支持图片 |

[成员配置](team.json)只描述专长。群公告根据[模型配置](models.json)生成角色与模型对照表。换上游时也要检查相应角色的模态说明。个人提示词和公告均不要求先读技能、开工单、按固定顺序委派或逐轮验收。调度、后台作业、任务板、群记忆和权限沿用 DS Bot 原生机制，各项目自己的约定继续适用。

所有角色使用 PTC，新成员默认预设为 PTC。安装时指定 `--ready-pair=Example` 会为 Example 备齐两名项目专属 Build，保留已有成员。其他项目可按需加人。自动入群的技术条件见下文。原有预授权、工作目录边界和 Workspace Write 保持不变。安装器会检查宿主的默认预设。若默认回退不符，请核对新增成员的实际预设。

## 可选方法

[生成器](team.mjs) 将 [pstack](catalog/pstack.json)、[Poteto 案例](catalog/poteto.json) 和 [其他方法](methods.json) 组成原生技能包 `pstack-dev`。成员可以看到 11 项简介，按需读取正文。各技能可单独使用，无需输入斜杠命令。旧 DSH 编排器不随此包加载。[来源与署名](../THIRD_PARTY_NOTICES.md)。

- pstack 提供工程实践和案例。
- dyl-mode 用于审视假设、简化方案。
- Team Kit 提供检查失败、验证和审查的方法。
- Continual Learning 支持记住用户明确的项目群长期偏好，限定本群。宿主的原生记忆设置保持不变。

可将 `expert.enabled` 设为 false，安装器会从新配置和群公告中略去 Expert，不删除已有成员。仅 Expert 的 QUOTA 且 HTTP 402 可带警告完成安装，群公告会注明安装时的状态。

## 直连和密钥顺序

[示例配置](../examples/cordis.patch.example.yml)使用四个直连提供方。凭证由 DS Bot 本机凭据服务或启动环境提供。配置文件只引用键名，安装团队不会导入密钥。按表中顺序配置，首选引用不带数字，备用引用依次加 `_2`、`_3`。

| 提供方 | 首选引用 | 槽数 | 上游 |
| --- | --- | ---: | --- |
| team-ds | TEAM_DS_API_KEY | 2 | OpenCode Go |
| team-glm | TEAM_GLM_API_KEY | 3 | 智谱 Anthropic 接口，模型 ID 为 glm-5.4，窗口 500,000 |
| team-kimi | TEAM_KIMI_API_KEY | 2 | Kimi Coding |
| team-m4 | TEAM_M4_API_KEY | 1 | MiniMax 订阅 |

示例中每次请求的输出上限为 32,768。DS Bot 0.4.15 的单个提供方只引用一个密钥。[本机适配](direct-keys.mjs)在产生回复或工具调用前遇到限流、额度或凭证错误时顺序切换，冷却结束自动优先用靠前的槽。GLM 每槽每分钟最多启动 60 次。上下文过长、取消、网络中断和普通服务错误不触发换钥匙。备用凭证仅用于预设的地址、模型和首选引用。

重新安装时，先关闭应用，按下节设置 DSBOT_APP 和 NODE，再运行 `"$NODE" dsbot/enable-direct.mjs`。脚本校验适配器版本并保留 `index.js.before-team-direct`。应用升级后需要复查，若版本校验失败请先重新适配。关闭应用并还原原版 index.js 可移除顺序切换与 Kimi 参数适配。若要恢复代理，还需恢复此前的提供方配置与成员模型。

所有附加适配均为可选项，仅面向可写的指定 Linux 构建。安装前备份应用与团队目录。

## 在 Linux 重新应用配置

使用 [DS Bot 0.4.15](https://github.com/Fei-Craft/DS-Bot/releases/tag/v0.4.15) 的桌面后端。脚本使用该版本内部接口，升级前请先在隔离目录复验。仅配置新的专用团队或已由本脚本管理的团队。预先配置模型，等待所有任务结束并退出 DS Bot 后执行。脚本校验配置，更新受管角色、目录和指定群，随后退出。首次创建成员会触发原生问候并消耗模型额度。不会导入旧会话、定时任务或 API 密钥。

```bash
export DSBOT_APP="$HOME/.local/opt/dsbot-0.4.15"
NODE="$DSBOT_APP/resources/primary-runtime/dependencies/node/bin/node"
"$NODE" --test dsbot/*.test.mjs
"$NODE" dsbot/install.mjs --ready-pair=Example "$HOME/Example" "$HOME/AnotherProject"
```

默认数据目录为 `~/.ds-bot`，私聊工作区为 `~/DS Bot`。其他团队需分别指定 `DS_BOT_DATA` 和 `DS_BOT_WORKSPACE` 并确认没有同目录实例在运行。群名取实际目录名。新增项目时指定相应目录，已有群和按需增补的成员保留。同名异路径或非受管群会停止配置以免串用。可直接使用仓库内的脚本。

## 项目级 Build 入群预授权

在 DS Bot 0.4.15 上可单独运行 `"$NODE" dsbot/enable-build-joins.mjs "$HOME/Example" "$HOME/AnotherProject"`。仅在用户明确授权对应项目后安装。此步骤针对特定版本的本机 DS Bot 插件，在下次启动时加载。普通团队安装不启用此策略。授权列表只保存在应用目录，升级后须重新核对。

- 只有当前群 Lead 本次会话中新建的受管 PTC Build 才能自动加入同群。名称需为 `Build N` 或 `群名 Build N`，指令以 `[DS Bot Dev]` 开头。这是授权匹配条件，普通自然语言派工未必满足。成员必须使用配置的 Build 模型，无独立目录、额外目录或其他群成员身份。Lead 和群都须使用 Workspace Write。授权绑定群 ID、管理员、项目真实路径及磁盘目录身份。
- 创建时经 Lead 原生权限挂载纯技能包 `pstack-dev`。同批只传 `group` 和 `add_members`，自动入群资格使用一次即失效。中断后先查名册，避免重复创建。私聊建员、跨群调入和混合修改按原审批流程处理。
- 安装脚本只认已核验的原版 `tools.js`，同目录留存 `tools.js.before-build-joins`。退出应用，将该备份还原到 `tools.js` 再启动即可关闭本地策略。已加入的成员保持原样。
