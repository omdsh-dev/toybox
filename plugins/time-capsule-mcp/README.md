# time-capsule-mcp —— 时间胶囊

把今天的想法封存，N 天后才能"挖出来"回看——写给未来的自己。MCP 服务器（零依赖，TS 源码 `src/time-capsule.mts`）。

## 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `seal` | `message` `openInDays`(1-365) `tag?` | 封存消息，返回胶囊 id |
| `list` | — | 列出所有胶囊状态（id/剩余天数），**不泄露内容** |
| `open` | `id` | 未到期只显示倒计时；到期才返回内容 |

## 数据位置

- 默认 `~/.dsh-capsules/`（每个胶囊一个 JSON 文件）
- 环境变量 `DSH_CAPSULES_DIR` 可覆盖（测试/隔离用）

## 诚实纪律

未到期的胶囊，服务器**拒绝返回内容**——哪怕文件就在本地磁盘上。密封即密封。

## 示例

```
seal { message: "给未来的自己留一条消息", openInDays: 365, tag: "future" }
→ 📦 时间胶囊已封存！id：<capsule-id>，365 天后可开启

open { id: "<capsule-id>" }   # 未到期
→ 🔒 仍在封印中（剩 365 天）……提前拆开就不灵了
```

## 开发

```sh
pnpm build:one time-capsule-mcp && pnpm test -- plugins/time-capsule-mcp
```

## 条件式接入

官方 Repository Plugin 依赖可用后，按 [docs/INSTALL.md](../../docs/INSTALL.md) 接入；source 指向 `plugins/time-capsule-mcp/.dsh-plugin`。
