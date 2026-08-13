# chinese-colors-mcp —— 中国传统色

61 色精选传统色库，前端配色秒变文化人。MCP 服务器（零依赖，TS 源码 `src/chinese-colors.mts`）。

## 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `color_search` | `keyword` | 按色名/典故/色系搜索，返回 HEX/RGB/典故 |
| `color_of_day` | `date?` | 按日期稳定返回"今日色" |
| `color_palette` | `series` `seed?` | 按色系（红/粉/紫/青/绿/黄/褐/白/墨）出 4 色和谐色板 |

## 示例

```
color_search { keyword: "黛" }
→ 黛蓝 #425066 · RGB(66,80,102) · 青系 —— 青黛沉蓝，远山含黛

color_of_day { date: "2030-01-15" }
→ 豆绿 #9ED048 —— 青豆的嫩绿，生机勃勃
```

## 诚实声明

色值与典故整理自公开传播的传统色卡（《中国传统色》整理与网络色卡合集），
个别色值在不同色卡间略有出入，以主流整理为准；色库为精选子集（61/数百）。

## 开发

```sh
pnpm build:one chinese-colors-mcp && pnpm test -- plugins/chinese-colors-mcp
```

## 条件式接入

官方 Repository Plugin 依赖可用后，按 [docs/INSTALL.md](../../docs/INSTALL.md) 接入；source 指向 `plugins/chinese-colors-mcp/.dsh-plugin`。
