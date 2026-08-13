# almanac-mcp —— 老黄历·今日宜忌

MCP 服务器（零依赖，TS 源码 `src/almanac.mts` → 产物 `server/almanac.mjs`）。开工前先问一句"今日宜 merge 吗"。

## 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `yi_ji` | `date?` `verbose?` | 干支日/五行/宜忌（五行池 + 星期彩蛋）/冲煞/幸运方向 |
| `chou_qian` | `seed?` | 12 支签（上上/上/中/下）+ 白话解，同 seed 同签 |
| `tang_shi` | `date?` | 10 首唐诗按日期稳定轮换 |

## 示例

```
yi_ji { date: "2030-01-15" }
→ 干支：丙午年 · 辛未日 | 五行属金 | 宜：谈判签约… | 忌：借贷担保… | 冲牛

chou_qian { seed: "today" }   # 同 seed 永远同一支签
```

## 算法诚实声明

- 干支：公历推算（年：`(year-4) mod 60`；日：基准 1900-01-31 甲子日）
- **不含农历/节气/神煞**；宜忌为按天干五行的简化池 + 星期彩蛋
- 仅供娱乐，勿用于真实择日决策

## 开发

```sh
pnpm build:one almanac-mcp && pnpm test -- plugins/almanac-mcp
```

## 条件式接入

官方 Repository Plugin 依赖可用后，按 [docs/INSTALL.md](../../docs/INSTALL.md) 接入；source 指向 `plugins/almanac-mcp/.dsh-plugin`。
