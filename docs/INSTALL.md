# toybox 条件式安装配置与后续验收

## 当前状态

toybox 插件源码和静态包可以在本仓库离线构建与验证，但运行时加载依赖
`@deepseek-ai/dsh-repository-plugin`。当前使用获授权的 registry 只读访问查询该包返回 HTTP
404，也没有发现官方改名包，因此本页暂时不是一条可从 npm 复现的安装
路径。

请等待官方 Repository Plugin 包通过权威来源可用，并以届时的官方文档确认
配置语法和运行时要求。不要用名称相似的第三方包代替。

## 依赖可用后的 Git source 配置

届时应使用正式发布仓库和完整 40 位 commit ref。toybox 插件包保持
`private: true`，不发布到公共 npm registry；下面的 Git source 配置目前仅作
条件式示例：

<!-- INSTALL -->
```yaml
- id: repository-plugins
  name: '@deepseek-ai/dsh-repository-plugin'
  config:
    repositories:
      - 'github:omdsh-dev/toybox#<COMMIT_SHA>&path:/plugins/almanac-mcp/.dsh-plugin'
```
<!-- /INSTALL -->

请将 `#<COMMIT_SHA>` 替换为 [README](../README.md) 发布 ref 表中的实际完整
commit。每行对应一个插件；最终配置位置和加载方式应以正式依赖的公开文档为准。

## 更新与卸载

依赖可用并完成首次运行验收后，更新时换用新的完整 commit ref；卸载时移除
对应 repository source。不要依赖分支名、短 hash、未记录的缓存路径或尚未
公开的 HMR 行为。

## 运行验收清单

官方依赖可用后，至少验证：

- 所选 skill 能被运行时发现，并且说明内容与源 `SKILL.md` 一致；
- 每个 MCP server 能完成 initialize、tools/list 和代表性 tools/call；
- 不同插件 source 固定到预期的完整 commit；
- 更新和卸载行为符合届时公开的 Repository Plugin 文档；
- 失败时不会暴露凭据、用户目录或非公开数据。

各插件的示例提示词见 `plugins/<id>/README.md`。本仓库的 `pnpm verify` 只覆盖
离线构建、仓库自有 packager、协议冒烟和 frontmatter，不替代上述运行验收。
