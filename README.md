# Lenspath · 3D 运镜分镜台

**[打开 Lenspath](https://nwjfb.github.io/lenspath/) · [下载离线版](https://nwjfb.github.io/lenspath/Lenspath-offline.zip) · [12 秒分镜包](https://nwjfb.github.io/lenspath/Lenspath-12s.zip) · [参与开发](TASKS.md) · [English](#english)**

想看从峡谷远景切到宇航员的头盔特写会不会太跳？写三句镜头描述，先看一遍运镜，再调整机位。确认后，把每镜首帧和提示词一起带到视频生成工具中。

![Lenspath 的三维取景器、分镜序列和镜头参数](https://nwjfb.github.io/lenspath/preview.png)

## 试拍一条 12 秒的分镜

打开页面后按空格，先看内置的 5 镜、24 秒示例《荒星来信》。把下面这段话粘到「AI 分镜」中，点「生成分镜」替换当前序列。可以撤销。

> 黄昏，24mm 远景缓慢推进 5 秒；接着从侧面环绕宇航员 4 秒；最后用 85mm 正面特写定格 3 秒。

| 时间 | 操作 | 看哪里 |
| --- | --- | --- |
| 0–5 秒 | 24 mm 远景推进 | 人物和星门的相对大小怎样变化 |
| 5–9 秒 | 从侧面环绕 65° | 剪切时视线方向是否连贯 |
| 9–12 秒 | 85 mm 正面定格 | 面罩有没有出框，红围巾的运动是否干扰视线 |

1. 拖动画面旋转机位，滚轮改变距离，也可以输入数值。点缩略图切镜，用左右移位按钮或拖放调整顺序。
2. 试着把第一镜焦距从 24 mm 改成 50 mm。先看原地改焦距的效果，再把距离改为约 12.3 m，让人物恢复接近原来的大小。比较星门在背景中的大小。
3. 点「导出分镜 → 完整分镜包」。解压后打开 `storyboard.md`，每镜有首帧、时码和独立提示词。将对应的 `01.png` 等文件在视频工具中绑定为 `@图1`。
4. 在项目菜单中打开 `project.json` 即可继续编辑。浏览器只保留最近一份本地草稿，换设备前请导出。

快捷键包括空格播放/暂停，← 和 → 切镜，G 显示三分线，F 放大取景器，Ctrl/Cmd+Z 撤销，Ctrl/Cmd+S 保存工程。

## 能做什么

- **镜头规划**。两个小型 TF–IDF 最近邻分类器识别中英文景别和运镜，规则提取数字、方位与光线。输入一次最多生成 8 镜，一个工程最多容纳 12 镜。详见[模型与失败案例](docs/ai.md)。
- **实时预演**。Three.js 实时渲染原创峡谷、星门与宇航员。支持固定、推进、拉远、环绕、横移、升起，3 种光线和 4 种画幅。按 24 fps 显示时间码，实时帧率取决于设备。
- **本地交付**。无需 API 密钥，描述和工程都留在浏览器。离线版是一个 HTML 文件，需要启用 WebGL 2。独立导出 PNG 会保存当前播放位置，ZIP 则保存每镜首帧，长边均为 1920 像素。

当前只有一个固定场景和一个人物。输入不会创建新角色、地形或表演。每镜执行一种预设运动，视频提示词由参数模板生成。极低机位可能被岩石遮挡，头盔反射为近似效果。此版本不导出视频。

## English

Lenspath is an offline 3D camera planner for filmmakers. Write a short Chinese or English shot list, preview the cuts in a procedural scene and export a ZIP containing PNG start frames, a Markdown shot list with Chinese video prompts, and a JSON project. The editor UI is in Chinese. Try the [live demo](https://nwjfb.github.io/lenspath/), press Space to play, then paste this into **AI 分镜** and select **生成分镜**.

> At dusk, 24mm wide shot, slowly push in for 5s. Then circle around the astronaut from the side for 4s. Finally, 85mm front close-up, hold still for 3s.

Drag to orbit, scroll to dolly, press G for thirds or F to enlarge. Use **导出分镜 → 完整分镜包** for a ZIP. The compact classifiers recognize framing and camera intent. One fixed set and one subject are included. It does not synthesize video.

## Build and test

Use Node.js 22.12+ and npm. The smoke test uses Google Chrome via Playwright.

```sh
git clone https://github.com/NWJFB/lenspath.git
cd lenspath
npm ci
npm test
npm run build
npm run smoke
```

Open `dist/index.html` directly. It bundles the renderer, classifier, UI, icons and licenses. The smoke test runs the build offline in a fresh browser context. It checks playback, undo/redo, ZIP contents, project round trips and portrait PNG output.

| Source | Responsibility |
| --- | --- |
| [director.js](src/director.js) | Training examples, classification, shot prompts |
| [model.js](src/model.js) | Project validation, film gate, trajectories and timeline |
| [stage.js](src/stage.js) · [landscape.js](src/landscape.js) · [explorer.js](src/explorer.js) | WebGL renderer, environment and character |
| [main.js](src/main.js) · [export.js](src/export.js) | Editing, undo history, local drafts and exports |

See [contribution notes](CONTRIBUTING.md), [task list](TASKS.md), [permissions](AGENTS.md), [security](SECURITY.md) and [changelog](CHANGELOG.md).

## License

[MIT](LICENSE). The standalone build includes notices for [Three.js](https://github.com/mrdoob/three.js), [Tabler Icons](https://github.com/tabler/tabler-icons) and [fflate](https://github.com/101arrowz/fflate).
