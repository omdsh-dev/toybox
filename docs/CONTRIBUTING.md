# toybox 贡献指南

> 本指南面向 toybox 协作者；纯用户安装请看 [INSTALL.md](INSTALL.md)。

## 环境

```sh
git clone https://github.com/omdsh-dev/toybox.git && cd toybox
pnpm install        # typescript + @types/node + vitest
```

前置：Node ≥ 22（MCP 服务器目标运行时）、pnpm。

## 新增一个 MCP 插件（推荐模板：抄一个现有的）

```
plugins/<id>/
├── src/<id>.mts              # TypeScript 源码（零依赖，只 import node:）
├── tsconfig.json             # { "extends": "../../tsconfig.base.json", "compilerOptions": { "outDir": ".dsh-plugin/server" }, "include": ["src/**/*.mts"] }
├── README.md                 # 简介/工具表/示例/诚实边界
├── tests/<id>.spec.ts        # vitest 协议测试（spawn server + JSON-RPC）
└── .dsh-plugin/
    ├── package.json          # name/version/private/type/license/scripts.prepare/dsh.mcpServers
    ├── prepare.js            # 复制任意现有插件（仓库维护的自包含静态插件 prepare）
    ├── .mcp.json             # { "mcpServers": { "<server>": { "type": "stdio", "command": "node", "args": ["server/<id>.mjs"] } } }
    └── server/<id>.mjs       # ← 构建产物，pnpm build 生成，勿手改
```

MCP 协议：stdio + **换行分隔 JSON**（参考 `tests/lib/mcp-client.ts` 的客户端，服务器端在任一现有插件里抄协议骨架）。

## 新增一个 skill 插件

```
plugins/<id>/
├── README.md
└── .dsh-plugin/
    ├── package.json          # dsh.skills: ["skills"]
    ├── prepare.js
    └── skills/<id>/SKILL.md  # frontmatter 必须有 name(小写连字符) + description
```

SKILL.md frontmatter 必须包含小写连字符形式的 `name` 和清晰的 `description`。

## 本地验证（必须全绿再提交）

```sh
pnpm build:one <id>   # 编译 TS
pnpm test -- plugins/<id>   # 协议测试
pnpm verify           # 全量：build + prepare 冒烟 + MCP 冒烟 + skill frontmatter
```

这里的 `prepare` 是 toybox 仓库自有、无外部依赖的静态 packager；它验证候选
schema 和产物可复现性，不声称与任何未发布的 Repository Plugin 契约兼容。

使用获授权的 registry 只读访问时，npm 当前没有提供 `@deepseek-ai/dsh-repository-plugin`。真实运行
时挂载必须等官方依赖通过权威来源可用后再做，并在 PR 描述里记录使用的正式
版本和验收结果。

## 提交与发布

1. 改源码 → `pnpm build` → `pnpm verify` → `pnpm test`
2. commit（插件代码与构建产物**一起提交**，`.dsh-plugin/` 是交付物）
3. `TOYBOX_GITHUB_REPOSITORY=omdsh-dev/toybox pnpm release:prepare`：把全部插件 pin 到新 HEAD，生成安装配置、ref 表和 catalog.json
4. 提交 publish 产物（README.md + catalog.json）
5. 准备 Git release commit；只有官方运行依赖可用并通过验收后，才把它作为可安装发布说明（见 INSTALL.md）

本仓库和所有插件包都保持 `private: true`。发布流程只生成 Git source 配置，不执行或承诺公共 npm 发布。

## 玩具箱纪律

- **好玩是第一生产力**，但验收标准不能少：每个插件必须能过仓库自有 packager，README 写清“什么时候用”
- **不重复造轮子**：正经通用插件（git 提交信息、代码规范……）去 dsh-hub，toybox 只收有梗的
- **诚实标注**：判断类技能要带证据；数据来源、算法简化、娱乐性质如实声明
- **格式边界**：当前候选包只声明 skills 与 MCP；在正式依赖发布前，不把本仓库 schema 描述成官方最新契约
- **零依赖**：MCP 服务器只允许 `node:` 内置模块（最终用户机器上没有 node_modules）
