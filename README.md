# Poteto Wish Coding · DS Bot

一套可直接按项目目录建立团队的 [DS Bot](https://github.com/Fei-Craft/DS-Bot) 配置。打开项目群，直接向 Lead 描述目标。团队使用原生对话、委派、记忆和 PTC 工具。角色提示只说明专长，是否并行、找谁帮忙、是否调用技能由模型根据任务判断。

| 成员 | 默认模型 | 专长 | 上下文配置 |
| --- | --- | --- | --- |
| Lead、Scout、Verify | DeepSeek V4.1 Flash | 文本需求理解、调查、独立检查 | 256K |
| Build | GLM 5.4 | 功能实现、批量修改、测试、看图 | 500K |
| Plan | K3.1 Pro | 长程规划、依赖分析、恢复方案、看图 | 256K |
| Expert | MiniMax M4 | 疑难问题、方案纠偏、创意与视觉 | 1M |

表中是示例配置。可用模型、上下文和图片支持取决于所选服务。默认每次最多输出 32,768 tokens。

## 先预览

在 GitHub 选择 **Use this template**，克隆自己的仓库。Node.js 22.19+，无第三方 npm 运行依赖。以下命令只读取仓库，不连接模型。

```bash
npm run preview
npm test
```

## 安装到 DS Bot

适配 Linux 解包版 [DS Bot 0.4.15](https://github.com/Fei-Craft/DS-Bot/releases/tag/v0.4.15)。安装器使用桌面端内部接口，版本变化时先用独立数据目录验证。普通安装无需修改应用文件。

1. **配置模型。** 已有提供方时，在 [dsbot/models.json](dsbot/models.json) 填写 DS Bot 已注册的 `provider/model` 和推理档位，并按实际能力编辑 [dsbot/team.json](dsbot/team.json)。若无 M4，可将 `expert.enabled` 改为 `false`。只使用已有模型时跳过下面的示例配置。
2. **准备目录。** 等待已有任务结束，完全退出桌面端并备份团队目录。首次使用请选择空团队或本模板已管理的团队。不要直接覆盖其他团队的配置。
3. **安装并重开桌面端。** 将下面的路径改成本机路径。参数可以是一个或多个已存在的项目目录，每个目录会建立一个同名群。默认五名核心成员，不含 Build。示例用 `--ready-pair` 为指定项目准备两名 GLM Build，省去临时建员的等待。

```bash
export DSBOT_APP="$HOME/.local/opt/dsbot-0.4.15"
NODE="$DSBOT_APP/resources/primary-runtime/dependencies/node/bin/node"
PROJECT="$HOME/Projects/Example"
"$NODE" dsbot/install.mjs --ready-pair="$(basename "$PROJECT")" "$PROJECT"
```

新成员首次问候会消耗模型额度。重复安装同一项目会复用已有成员。默认数据目录为 `~/.ds-bot`，成员的私聊工作区为 `~/DS Bot`。项目群使用项目路径和 Workspace Write，目录授权与工具权限由 DS Bot 管理。修改配置不会清空旧对话。不同路径的同名群会被拒绝，避免混用项目。

## 使用四模型示例

[examples/cordis.patch.example.yml](examples/cordis.patch.example.yml) 提供 PTC 预设、默认模型、接口地址和输入类型。**已有配置时按插件 id 合并，保留其他提供方。** 在完全退出桌面端后，只有从零配置的用户才需要执行下面的复制命令。应在运行安装器之前完成这一步。

```bash
PROFILE="${DS_BOT_DATA:-$HOME/.ds-bot}/profiles/ds-bot"
mkdir -p "$PROFILE"
cp -n examples/cordis.patch.example.yml "$PROFILE/cordis.patch.yml"
```

在 DS Bot 本地凭证服务中配置下表的引用，或通过安装器和桌面端都能继承的环境提供。不要在仓库、群公告或聊天中粘贴密钥。只给安装终端设置变量时，从图标启动的桌面端可能读不到这些变量。

| 服务 | 首选凭证名 | 可选的备用凭证名 |
| --- | --- | --- |
| OpenCode Go | `TEAM_DS_API_KEY` | `TEAM_DS_API_KEY_2` |
| 智谱 | `TEAM_GLM_API_KEY` | `TEAM_GLM_API_KEY_2`、`TEAM_GLM_API_KEY_3` |
| Kimi Coding | `TEAM_KIMI_API_KEY` | `TEAM_KIMI_API_KEY_2` |
| MiniMax 订阅 | `TEAM_M4_API_KEY` | 无 |

普通安装只使用首选凭证。要启用备用凭证顺序切换或适配 Kimi 的 thinking 参数，请在首次建员前阅读[可选的本机适配和回退说明](dsbot/README.md#直连和密钥顺序)。另有[项目级 Build 入群预授权](dsbot/README.md#项目级-build-入群预授权)。两项适配均需单独执行，只适用于校验通过的构建。

## 方法库

Pstack、dyl-stack、Cursor Team Kit 和 Continual Learning 共用原生技能目录。模型可独立选用，日常对话无需先执行斜杠命令。项目自己的约定和权限仍然有效。

- [团队和配置说明](dsbot/README.md)
- [角色与输入能力](dsbot/team.json) · [模型路由](dsbot/models.json) · [可选方法](dsbot/methods.json)
- [Pstack 规则](dsbot/catalog/pstack.json) · [Poteto 案例](dsbot/catalog/poteto.json) · [原文索引](docs/POTETO-SOURCES.md) · [离线参考手册](docs/POTETO.html)
- [许可与来源](THIRD_PARTY_NOTICES.md)

2.0 使用 DS Bot 原生团队。旧版 DSH 插件保存在 Git 历史中，升级不会自动迁移旧插件的会话、权限或密钥。
