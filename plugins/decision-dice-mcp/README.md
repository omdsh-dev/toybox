# decision-dice-mcp —— 决策骰子

选择困难时的"天意裁决"。MCP 服务器（零依赖，TS 源码 `src/decision-dice.mts`）。

## 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `flip` | `question?` `seed?` | 抛硬币：正面/反面 |
| `roll` | `sides`(2-100) `count`(1-10) `question?` `seed?` | 掷骰子，含总和/平均 |
| `fate` | `options`(2-10) `question?` `seed?` | 命运抉择 + 经典决策技巧提示 |

## 示例

```
fate { question: "今晚吃什么", options: ["火锅", "烧烤", "面"] }
→ 天意裁决：烧烤（第 2 个选项）
→ 💡 如果你对结果感到抗拒，说明你心里其实已有答案——
   选让你如释重负的那个，而不是让你焦虑的那个。
```

## 设计说明

- 全部工具支持 `seed`：同 seed 同结果（可复现、可测试）
- `fate` 的决策技巧来自心理咨询的"掷硬币法"——真正的目的是照见自己的偏好，不是随机

## 开发

```sh
pnpm build:one decision-dice-mcp && pnpm test -- plugins/decision-dice-mcp
```

## 条件式接入

官方 Repository Plugin 依赖可用后，按 [docs/INSTALL.md](../../docs/INSTALL.md) 接入；source 指向 `plugins/decision-dice-mcp/.dsh-plugin`。
