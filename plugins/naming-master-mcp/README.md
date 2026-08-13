# naming-master-mcp —— 取名大师

程序员起名困难症终极解药。MCP 服务器（零依赖，TS 源码 `src/naming-master.mts`）。

## 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `name_it` | `subject` `style` `count`(1-5) `seed?` | 按主题+风格生成名字，附含义；同 seed 同结果 |
| `name_styles` | — | 列出四种风格 |

## 风格

| 风格 | 效果示例（seed=x） |
|---|---|
| `gu_feng` 古风 | 书斋、月坞、竹卷（前缀×后缀，各带含义） |
| `cyber` 赛博 | quantumx、cyberprime |
| `minimal` 极简 | xdup（实验性；去重） |
| `geek` 程序员梗 | it-works-now、segfault（"命名的艺术在于诚实"） |

## 主题

`variable` `function` `class` `project` `module` `pet` `command`

## 设计说明

- 确定性：FNV-1a 哈希 + seed，同 seed 永不翻车
- 词库是精选池（非 AI 生成），含义逐条人工标注

## 开发

```sh
pnpm build:one naming-master-mcp && pnpm test -- plugins/naming-master-mcp
```

## 条件式接入

官方 Repository Plugin 依赖可用后，按 [docs/INSTALL.md](../../docs/INSTALL.md) 接入；source 指向 `plugins/naming-master-mcp/.dsh-plugin`。
