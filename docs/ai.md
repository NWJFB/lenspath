# 自然语言分镜 · Local shot planner

Lenspath fits two small supervised classifiers in the browser. They infer a camera move and a shot size from Chinese or English. Numeric settings and lighting use deterministic parsing. No API key, network request or downloaded model is needed. The planner controls a built-in 3D scene and exports Chinese prompts for a separate video generator.

## 先试一个 12 秒段落

同一段落可以用中文或英文描述。每镜写一种主要运动，句子之间用分号、换行或转场词分隔。

> 黄昏，24mm 远景缓慢推进 5 秒；接着从侧面环绕宇航员 4 秒；最后用 85mm 正面特写定格 3 秒。

> At dusk, 24mm wide shot, slowly push in for 5s. Then circle around the astronaut from the side for 4s. Finally, 85mm front close-up, hold still for 3s.

| 镜头 | 起始机位 | 观察重点 |
| --- | --- | --- |
| 远景推进，5 秒 | 背后 0°，24 mm，距离 5.9 m | 开场交代人物与遗迹的相对位置。检查推进结束时还剩多少环境。 |
| 全景环绕，4 秒 | 右侧 90°，40 mm，距离 6 m | 机位沿弧线转向正面。注意肩线、面罩和背包的遮挡变化。 |
| 特写定格，3 秒 | 正面 180°，85 mm，距离 3 m | 镜头停在面罩上。检查剪接前后人物朝向，以及头盔是否被裁切。 |

光线沿用上一镜的设置，直到出现新的时间提示。上面三镜都采用黄昏光。调整焦距或机位后，重新预览，再导出首帧。将首帧添加到视频生成工具中，绑定到提示词开头的 `@图1`。标签仅用于标记参考图，需要在目标工具里完成绑定。生成结果和运镜的精确程度取决于该工具。

## 代码接口

在项目根目录运行 `node` 打开交互环境，再粘贴下面的代码。接口来自 [director.js](../src/director.js)。

```js
const { planShots, shotPrompt } = await import('./src/director.js')

const shots = planShots('月夜，中景平移五秒；然后正面特写定格三秒')
console.log(shots)
console.log(shotPrompt(shots[1], '9:16'))
```

| 接口 | 输入与返回值 |
| --- | --- |
| `planShots(text)` | 接收描述字符串。最多读取前 4096 个 UTF-16 代码单元，保留前 8 个有效片段。返回 1–8 个镜头对象。空白输入返回一个默认镜头。 |
| `shotPrompt(shot, aspect)` | 接收当前镜头对象和画幅，默认 `16:9`，返回含首帧绑定的中文提示词。手动修改后的参数会写入提示词。 |

| 字段 | 取值和含义 |
| --- | --- |
| `name` | 由景别和运动组成的简短中文名称 |
| `motion` | `still` 固定、`push` 推进、`pull` 拉远、`orbit` 环绕、`track` 横移、`rise` 升高 |
| `lens`、`duration` | 18–120 mm，1–15 秒。显式数字四舍五入后限制在支持范围内 |
| `light` | `dusk` 黄昏、`day` 白昼、`night` 月夜 |
| `azimuth` | −180° 到 180°。背后为 0°，右侧为 90°，正面为 ±180° |
| `elevation` | −10° 到 65°。负值表示低机位仰拍，正值表示高机位俯拍 |
| `distance`、`targetY` | 起始距离 1.5–24 m，对准高度 0.5–1.9 m |

## 两个模型如何分工

1. 首先规范全角字符和常用中文数字，按句号、分号、换行或“然后”“最后”“then”等切分。逗号通常保留在镜头内。简单的否定短句会被过滤，例如“不要推进，改为拉远”。
2. 模块加载时，从内置的原创中英文标注短语拟合两个独立分类器。中文使用连续 2–4 字片段，英文使用简化词干和相邻词组。忽略部分单独出现的背景词，例如“宇航员”“镜头”和“the”。
3. 每条训练短语是一篇文档。词项在单条短语中只计一次，权重为 `1 + ln((1 + 文档数) / (1 + 含该词项的文档数))`。推理时仅使用训练词表中的特征，计算查询与训练短语之间的余弦相似度。每个类别保留最高得分。最高分低于 0.34，或与第二名的差值小于 0.02 时，分类器放弃判断。这些阈值是工程取值，不能当作概率。
4. 运镜缺省时使用固定机位。景别缺省时根据焦距和运动选择构图。规则模块单独读取焦距、时长、方位、俯仰和光线。提示词由当前参数按模板生成。
5. 每种景别指定目标平面的垂直可见高度。16:9 下用 `距离（m）≈ 可见高度（m）× 焦距（mm）/ 20.25（mm）` 估算初始位置，再按 0.1 m 取整并限制范围。[相机实现](../src/model.js)会根据画幅、运镜进度和地面高度修正实际取景。

## 已知边界与验证

- 输入应描述摄影机操作。模型词表很小，无法可靠区分所有演员动作与机位动作，也不理解复杂否定、指代或长篇叙事。场景、人物及运动轨迹由渲染代码提供。
- 每镜只执行一个预设。环绕固定转过 65°，横移固定从左到右。要求反向、半圈或整圈时需要另行调整代码。“zoom in”会映射为固定焦距的机位推进。没有连续光学变焦。
- 画幅、焦距和距离的限制可能改变预期景别。尤其是 18 mm 的面部特写，最小距离 1.5 m 会限制主体占比。以预览为准。
- 用 `node --test test/director.test.js` 运行[回归用例](../test/director.test.js)。增加训练短语前，先写出失败的描述、期望参数和一条容易混淆的反例。回归结果无法推断真实用户文本的准确率。评估泛化能力需要单独收集、标注并保留未参与调参的测试集。
