# Lenspath 协作与权限

适用于仓库内的开发与自动化协作。从[任务清单](TASKS.md)选一个可验证的目标。只修改相关文件，保留他人未提交的改动。

## 协作分工

下表借用 [GitHub 组织仓库角色](https://docs.github.com/en/organizations/managing-user-access-to-your-organizations-repositories/managing-repository-roles/repository-roles-for-an-organization)说明建议分工。Markdown 不授予权限。实际操作受仓库所有者、角色、分支规则、工作流令牌和部署环境约束。[个人账户仓库](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/permission-levels-for-a-personal-account-repository)区分所有者和协作者，外部贡献者可以从公开仓库的 fork 提交 PR。

| 角色参考 | 建议承担的工作 |
| --- | --- |
| Read | 阅读源码、在本地复现问题、通过 fork 提交改进 |
| Triage | 核实复现步骤，应用已有标签，标记重复报告，邀请评审 |
| Write | 在获准的分支推送修复，补测试，按分支规则评审或合并 PR |
| Maintain | 协调版本、复核 CI、管理合并方式和 Pages 发布来源 |
| Admin | 管理访问、分支保护、可见性和敏感设置，复核权限变更 |

**自动化的授权边界**

默认可在本地阅读、修改、构建和测试。写入远端、合并、发版、触发线上部署、调整仓库权限或变更密钥前，核对有权限的负责人是否已明确批准对应操作和目标。已有授权覆盖的动作可以直接执行。不要将令牌、密钥、私人素材或未脱敏日志写入仓库、网页或 PR。

## 开发与检查

使用 [package.json](package.json) 指定的 Node.js 22.12 或更高版本。安装依赖可能用到网络。浏览器冒烟测试需要 [Playwright 可调用的 Chrome](https://playwright.dev/docs/browsers#google-chrome--microsoft-edge)。

```sh
npm ci
npm test
npm run build
npm run smoke
```

- 修改[分镜解析](src/director.js)时，增加一条目标描述和一条易混淆的反例。保持本地推理，更新[模型说明](docs/ai.md)。
- 修改[工程格式或运镜](src/model.js)时，验证旧工程导入、数值边界和镜头切点。修改[渲染](src/stage.js)时，实看横竖画幅和导出帧。
- [构建脚本](build.js)将资源打包到 `dist/index.html`。修改源文件，避免手改构建产物。离线使用无需外部字体、CDN 或 API 密钥。
- PR 记录实际运行的命令、结果、未验证项和原因。区分本地检查与远端 CI。界面变化附前后截图和复现条件。

## CI 与发布

PR 的 CI 只做验证，避免向外部贡献代码提供发布凭据。部署任务只处理获准的提交和构建产物。维护者按 [GitHub Pages 发布来源说明](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)核对设置，完成[发布清单](TASKS.md#每次发布前)。本地构建通过后，仍需独立核验在线页面。
