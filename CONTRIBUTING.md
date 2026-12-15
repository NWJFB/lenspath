# Contributing to Lenspath

中文和英文的 Issue、讨论和 PR 都欢迎。Issues and pull requests are welcome in Chinese or English.

- [Pick a task / 选择任务](TASKS.md) or open an [issue](https://github.com/NWJFB/lenspath/issues/new) with the smallest reproducible case.
- Fork the project, create a focused branch and keep unrelated changes out. See [AGENTS.md](AGENTS.md) for the collaboration and deployment boundaries.
- Run `npm ci`, `npm test`, `npm run build` and `npm run smoke` using Node.js 22.12+ with Google Chrome. Double-click `dist/index.html` to check your change offline. Rebuild after source changes.
- Describe the original behavior, new behavior, reproduction steps and test results in the PR. Mention anything you could not verify. Do not commit built HTML, account data, secrets, or private references.

## 报告问题时请给出可复现的样例

- **解析**。贴出一条虚构或已脱敏的描述，列出预期和实际的镜头数量、景别与运动。修复时补一个回归用例和一个近义反例。
- **画面**。写清浏览器、设备、横竖画幅、光线、焦距和时间码。优先附精简的工程 JSON。检查标题和镜头名中是否含私人信息。
- **导出**。写清使用了哪个按钮，注明是独立 Markdown、当前画面还是 ZIP 包。说明输出尺寸、镜头数量以及重新导入结果。

For changes to the planner, include a positive example and a confusing counterexample. For rendering changes, compare the same camera position, aspect ratio, light and frame time. Keep all shipped resources usable without a connection. Add notices for any redistributed third-party material.

For potential security problems, follow [SECURITY.md](SECURITY.md).
