# 市场收录提交材料

向 [`awesome-dsh-plugin`](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin) 提交收录时需要的全部内容。

## 要提交的文件

把 [`joker-ryan__deepseek-harness-watchdogtimeout.yml`](joker-ryan__deepseek-harness-watchdogtimeout.yml)
放到目标仓库的 `data/plugins/` 目录下（文件名必须与 URL 推导出的 slug 一致）：

```
data/plugins/joker-ryan__deepseek-harness-watchdogtimeout.yml
```

**只加这一个文件。** 两个 README 由脚本从 `data/plugins/*.yml` 生成，PR 合并后自动重建；手工编辑 README 是历史上 PR 冲突的主要来源。

## PR 标题

```
Add joker-ryan/deepseek-harness-watchdogtimeout
```

## PR 描述

```markdown
Adds one entry: `joker-ryan/deepseek-harness-watchdogtimeout`.

Per-model first-token and stream-idle deadlines for DSH model requests.

What it actually adds over the provider-level `streamIdleTimeoutMs`
that `llm-pi-ai` already ships:

- a **first-token** deadline, which the adapter does not have;
- **per-model** overrides (the adapter configures it per provider);
- a page that shows, per model, which budget is in effect.

Both deadlines are armed only while a provider read is outstanding, so tool
execution and consumer processing time are never charged to the budget.
Expiry emits DSH's `TIMEOUT` failure code, so the existing retry policy
handles it; the plugin never retries on its own.

The bundle is off by default.

Checklist:
- `package.json` declares `dsh.bundle.patch` → `./cordis.patch.yml`
- repo has the `dsh-plugin` topic
- description matches the code (no numbers or API names that do not exist)
```

## 提交前的自查清单

| 项目 | 状态 | 说明 |
|---|---|---|
| `dsh.bundle.patch` 存在 | ✅ | 远端 `package.json` 已确认，`cordis.patch.yml` 可访问 |
| 文件名为 `owner__repo.yml` | ✅ | `joker-ryan__deepseek-harness-watchdogtimeout.yml` |
| `url` 是 `https://github.com/owner/repo` | ✅ | |
| `category` 合法 | ✅ | `model`（已对照官方取值表） |
| `description.en` 单行、非空、以句号结尾 | ✅ | 含冒号，已加单引号，否则 YAML 解析失败 |
| 文件内无注释 | ✅ | 官方明确要求 |
| `dsh-plugin` topic | ✅ | 已通过 API 设置 |
| 仓库有真实可运行代码 | ✅ | 15 个文件，含两套测试 |
| 一个 PR 最多 3 条 | ✅ | 本 PR 只加 1 条 |
| **仓库创建满 1 天** | ⏳ | **未达标**，见下 |

## ⚠️ 当前唯一阻塞项：仓库年龄

仓库创建于 `2026-12-18T17:25:44Z`，CI 要求满 **24 小时**。

- 达标时间：`2026-12-19T17:25:44Z`（UTC）
- 换算本地：**2026-12-20 01:25:44**（Asia/Taipei）

在此时间之前提交，Submission gate 会以「仓库不到 1 天」为由失败。

官方说明这一点是自动检查，且**不是对插件的评价**，只是过滤掉「提 PR 前几分钟才建好」的仓库。既然结论会自动重跑，提前提交也不会永久失败——但更干净的做法是等到达标再提。

## 为什么选 `model` 分类

官方要求「选贴合插件实际做的事的分类」。本插件修改的是**模型请求**的传输层期限（拦截 `llm/stream`），不是界面外观，也不是工具能力，因此归入 `model`（Models & Providers）。

如果维护者认为更贴切的分类，他们会直接改，不会打回。

## 可选：之后能补的东西

- **npm 发布**：市场会展示下载量。注意官方实测「新包 `npm publish` 返回时未必装得上」——提交前需确认 `registry.npmjs.org/dsh-watchdog-timeout` 的 `dist-tags.latest` 等于你的版本，且 `dist.tarball` 能下载。
- **图标**：市场卡片只收 **GitHub 托管的位图**（png/jpg/jpeg/webp），**SVG 会被拒**。当前 `icon.svg` 无法直接使用；若要卡片图标，需要转成 PNG 放到仓库并加 `icon:` 字段，否则回退为你的 GitHub 头像。
- **截图**：在仓库根放 `screenshots.json` 即可，但本次明确要求不提供截图，故未添加。