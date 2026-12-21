# Lenspath · 3D 运镜分镜台

**[在线试拍](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0) · [下载离线版](https://lenspath-studio.rocky-boar-8571.chatgpt.site/Lenspath-offline.zip) · [0.11 源码](https://lenspath-studio.rocky-boar-8571.chatgpt.site/Lenspath-source.zip) · [开发任务](TASKS.md) · [English](#english)**

林岚走到天台边上，周野从另一侧靠近。等他们开口，摄影机应该越过谁的肩膀？把两句对白粘进 Lenspath，在三维场景里排一遍，再把带切点的相机交给 Blender，或把无声预演和字幕交给剪辑。

![Lenspath 的三维取景器、分镜序列和镜头参数](src/cover-editor.webp)

Lenspath 在浏览器里工作。离线版解压后直接打开 `Lenspath-v0.11.0.html`，无需登录、API 密钥或在线模型。剧本、图片、视频、音频和角色模型在本机处理，编辑器不会上传这些素材。编辑器为中文，运镜描述支持中文和英文。三维预览需要 WebGL 2，视频编码还需要浏览器提供相应的 WebCodecs 编码器。

## 手机与电脑

手机和电脑打开[同一个网址](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0)。手机竖屏时，首屏下方可直接进入剧本分镜、视频转白模、多轨剪辑和取景。点「进入工作台」打开三维工作台。

| 操作 | 手机 | 电脑 |
| --- | --- | --- |
| 调镜头 | 单指在预览里旋转，双指捏合推拉。点下方「镜头」改焦距。 | 鼠标拖动旋转，滚轮推拉，在右侧改参数。 |
| 排走位 | 点底部「走位」。横屏让预览和操作区并排显示。 | 打开走位面板，拖动俯视图中的人物。 |
| 剪片 | 双指缩放时间线，拖动标尺定位，点底栏「分割」。点「素材」和「属性」切换面板。 | 拖动标尺，按 S 分割。左右两栏同时保留。 |

旋转屏幕会保留当前操作。换设备时请先保存工程 ZIP，再把文件传到另一台设备打开。浏览器本地草稿不会跨设备自动同步。剪辑 ZIP 包含原素材。

视频解码能力取决于浏览器。无法逐帧解码内置样片时，剪辑台会打开可操作的静帧分镜。此模式只用于内置示例，不转换你的素材。处理大文件和长时间导出建议使用电脑。

## 一起拍《晨昏线》

[播放样片](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#film) · [查看片场](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#venues)

在首页点「播放样片」，再点播放器下的「打开分镜工程」。在「冰川之门」沿着四个切点试拍，也可以从「三维片场」载入。按撤销可回到切换前的工程。

| 时间 | 镜头 | 试着调一调 |
| --- | --- | --- |
| 0–4 秒 | 冰湖尽头 | 看看探险者与光环之间留了多少空间。 |
| 4–7 秒 | 风起 | 修改第二个关键帧的目标高度，让衣摆留在画面内。 |
| 7–10 秒 | 回望 | 调整景深，比较雪镜和远山的清晰度。 |
| 10–14 秒 | 晨昏线 | 拉远时保持人物在光环中心，换成竖画幅检查构图。 |

披肩、飘雪和湖面倒影由浏览器实时计算，远山是 AI 绘制的环景背景。三维工程保留镜头、角色和调色，示例片的立体声音轨与片头片尾淡化在成片中。重做声音可在多轨剪辑中导入音乐。旧工程使用的两名内置角色也会换装，自带 GLB 的角色保持原样。

## 从构图到接戏

[打开首页](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0)。用箭头或横滑换画面，点「画幅」比较 16:9、9:16、2.39:1 和 1:1。选中竖屏后点「取景试拍」，人物和画幅会保持在预览位置。可以继续拖动画面、改变模拟焦距，再保存单帧。按 Esc 或点 × 退出画幅预览。三张底图与四幅常用工具插图由 AI 生成。

在「创作工具」里选择前期、拍摄或后期，点卡片直接打开工具。按 Ctrl/⌘ + K 可按阶段和多个关键词筛选，方向键选择，回车打开。点「我的项目」可查看本机版本和片场模板。

1. 在[三维工作台](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#studio)选第二镜，暂停后按 **O** 打开叠影。调低上一镜末帧的不透明度，比较两镜中人物的视线和位置。播放或切镜会自动关闭叠影，导出的画面不含这层参考。
2. 打开「镜头实验室」，选一种调色效果并开启对比。拖动画面上的分界线检查肤色、阴影和高光，选好后再应用。

## 多轨剪辑

[打开 Lenspath Cut](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#edit) 先试剪《晨昏线》。点主画面中间，按 S 分割，拖一个镜头到另一个镜头上换序。把播放头移到 6–10 秒的叠画片段，选中它，直接在预览窗拖动画中画。点击「导出」即可生成带字幕和声音的成片。

**只复看一个切点**。将播放头放在切点前按 **I**，移到切点后按 **O**，打开「循环预览」。手机可点「入点」「出点」。没有标记时循环当前片段。修改剪辑会清除选段，视频导出始终使用完整时间线。

![Lenspath Cut 五轨时间线和预览](src/cover-cut.jpg)

1. **导入。** 新建空白剪辑，或在未编辑的示例上直接导入。视频和图片接到 V1，音频接到 A2。点素材缩略图可再次追加，点右下方的叠放图标可从播放头加入 V2。「当前分镜」取每个三维镜头的中帧并沿用镜头时长。需要动态画面时可导入三维预演生成的视频。
2. **精剪。** 拖动两端裁剪，按住 Shift 暂时关闭吸附。Alt + 左右方向键在同轨换序，方向键逐帧，空格播放。Shift + Delete 删除并收拢同轨后续片段，Ctrl/Cmd + Z 撤销。变速范围为 0.25–4 倍，声音随速度改变音高。分离原声后，调整画面不会联动原声。
3. **声音与字幕。** 选带声音的片段可分离音频、设置淡入淡出或剪除静音。静音检测按帧计算各声道能量，以 −40 dB 为阈值，内部停顿至少 12 帧，两端各留最多 3 帧余量。只修改所选轨道。如果要同步剪人声和画面，先剪除停顿再分离音频。T1 支持手写字幕和无重叠的 UTF-8 SRT，输入时间会对齐到 24 fps。
4. **保存与交付。** 离开页面前保存工程 ZIP，包含素材库里的完整文件和剪辑清单，可从「打开」恢复。视频支持横屏、竖屏、方形，长边 1280 或 1920 像素，优先 MP4，编码器不支持时尝试 WebM。预览静音不影响导出。另可导出 SRT、当前帧 PNG。

适合短片。时间线最多 5 分钟、120 段，素材库最多 36 个文件、400 MiB。单个音视频不超过 5 分钟，音视频合计不超过 10 分钟。解码和渲染占用内存，建议使用桌面 Chrome 或 Edge。输入格式取决于浏览器解码能力，声音限单声道或双声道、最高 96 kHz。

### 开源组件与工程交换

| 项目 | 接入范围 |
| --- | --- |
| [OpenCut Classic](https://github.com/OpenCut-app/OpenCut/tree/238750c0250650f1254cf7a4738f8e8c8a0c268c/apps/web/src/timeline) | 将时间尺、滑杆缩放与像素吸附阈值适配到 24 fps 时间线。[实现](src/editRuler.js)和 [MIT 声明](docs/OpenCut-LICENSE.txt)。 |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 浏览器本地读取音视频、按时间取帧、编码与封装。使用未改动的 [1.66.8 源码](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz)，MPL-2.0。 |
| [LosslessCut](https://github.com/mifi/lossless-cut) | 先选中对应原片，再从属性导入 .llc v1/v2，按原速替换所选段。导出 .llc v2 汇集所选轨道上同一素材的源选段，不带混音和画面效果。 |
| [HyperFrames](https://github.com/heygen-com/hyperframes) | 从「导出」下载 HTML 工程和用到的完整原片，解压后按包内说明运行 CLI。保留叠画、字幕、变速与音量。画面淡化未迁移，字体与切割后的声音淡变可能有差异。 |

## 自动浏览片场

滚到[三维片场](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#venues)时，六张片场图每四秒向左轮换。点底部的暂停键停住，也能左右滑动、点圆点或箭头。滚出可见区域、切到后台或把鼠标移到「用这个片场」上，轮播会暂停。开启系统的「减少动态效果」后默认手动浏览。

## 创作工具

[打开创作工具](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#create)。在工作台也可以按 Ctrl+K 或 ⌘K 搜索下列名称。

| 入口 | 试拍方法 | 可以带走什么 |
| --- | --- | --- |
| [照片运镜](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#photomove) | 选「雨夜来信」或工作台当前帧，定好起幅和落幅，选推进或平移。支持横屏、竖屏和方形。 | 1–15 秒的 24 fps 无声视频，或两张 PNG、运镜参数和提示词。基于二维裁切，画幅以外的内容不会补画。 |
| [参考图配色](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#match) | 选参考图，比较分界两侧的效果，调匹配强度，应用到本镜或全片。 | 色卡与预览、调色参数、33³ sRGB `.cube`。按颜色分布拟合六个参数，不保证两幅画面逐像素一致。LUT 不含景深、暗角、颗粒。 |
| [音乐卡点](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#musiccut) | 试听 96 BPM 示例，每四拍一镜。也可导入不超过 3 分钟、32 MB 的音频，检测重音或手动打点。 | 时码 CSV、音轨 WAV。标记对应镜头结束帧，超出 15 秒的单镜会显示偏差。套用只改变镜头时长。 |
| [分镜墙](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#shotwall) | 拖拽镜头或按 Alt 和方向键换序，调帧数，检查跳位和越轴，再应用。 | 首帧、中帧或尾帧联系表、逐镜生成任务单、工程 ZIP。镜头时长改变也会影响运镜和走位速度。 |
| [ComfyUI 任务包](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#workflow) | 导入 File → Export (API) 的 JSON，选择要写入的节点。没有模板也能导出图片与提示词。 | 每镜首尾 PNG、文本、时码清单，绑定模板后另附各镜 API JSON。Lenspath 不会向服务器提交任务。 |

### 将分镜带进 ComfyUI

1. 使用在本机已验证的工作流，导出不超过 2 MB 的 API JSON。界面画布格式和包含未展开子图的文本输入无法直接替换。
2. 选择一个可直接编辑的 `CLIPTextEncode` 正向文本节点。可选两个不同的 `LoadImage` 节点绑定首尾帧，以及一个 `KSampler`、`KSamplerAdvanced` 或 `RandomNoise` 种子节点。仅修改选中的字面值。节点连线、模型、输出路径和其他设置随模板保留。
3. 逐镜修改文字，导出全片。把包内的 `input/Lenspath/` 放进本地 ComfyUI 的 `input/` 下，检查旧文件重名、帧数、分辨率和依赖。每份 `api/NN.json` 是独立的工作流对象，由外部客户端作为 `prompt` 字段提交。可参考 [ComfyUI 官方 API 示例](https://github.com/Comfy-Org/ComfyUI/blob/master/script_examples/basic_api_example.py)。分享前核对模板原有的私有参数和图片。

## 先试这三个镜头练习

1. **同一张图，取三个景。** 在首页切换「极昼之门」「雨夜来信」「鲸与星海」。点「取景试拍」或屏幕右下的取景框图标。先用 16:9 拍全景，再换 9:16 拖到人物身上，最后拉到 85 mm 拍局部。也可导入自己的 PNG、JPEG 或 WebP。点「下载镜头包」得到不带辅助线的独立 JPG、分镜表和 Markdown。这里按 24 mm 参考图做数字裁切，不能从原图恢复画外内容。关闭弹窗后拍下的镜头仍在，刷新前请下载。
2. **同一场戏，试三种机位。** 向下滚到《天台回响》，暂停后拖动时间轴。原片共 192 帧，按 24 fps 播放。摄影机从 28 mm 转到 58 mm，绕过 134°。点「试试运镜对照」，把 B 改为「急推急停」，把 C 改为「贴地升起」。在中段停下，比较头顶空间和运动方向，导出首中尾九宫格。关掉对照窗口会保留原工程。点「用方案 B 创建工程」才会把示例带入工作台。若要比较自己的工程，用工作台里的「一镜三拍」。
3. **看清推近和变焦的区别。** 在「焦距实验」切换 18 mm 和 120 mm。固定机位保持 5 m 距离。滑动变焦会同步改变焦距和距离，主体大小大致不变，观察后方拱门。点「带入工作台」将摄影机参数应用到当前镜头，可撤销。滑动变焦生成两个可编辑的关键帧，固定机位会将当前镜头改为静态。

首页三幕是原创 AI 概念图，环境音默认关闭。天台短片来自 Lenspath 三维工程。焦距实验使用独立的实时三维演示场景，只把机位参数带回原工程。

[实机预演](src/arc.mp4) · [可编辑工程](src/arc.json) · [三机位对照](src/takes.js) · [焦距实验](src/optics.js)

## 把一页剧本排成能试剪的分镜

从首页进入工作台，或在页面地址末尾加 `#studio` 直达。点「工具」或按 **Ctrl+K**（macOS 用 **⌘K**）搜索，按 ↑ / ↓ 选中，按 Enter 打开。地址末尾加 `#tour` 看实机演示，`#optics` 试焦距，`#finder` 进入导演取景器。

1. **留一个可恢复的版本。** 在「项目资料库」点「保存版本」。挑选「海岸客厅」试拍窗边逆光，或在「星际回廊」检查向纵深推进的透视。打开场景模板会载入相应的示例工程。只想给现有戏换布景，直接用工作台的场景选择器。
2. **用剧本排机位。** 打开「剧本工作室」，试排《末班电车》的两场九镜。也可以粘贴原文，或导入 UTF-8 的 TXT、MD、SRT。按场次勾选最多 12 段，绑定演员，点正文看首尾帧。比较「对白正反打」「情绪近景」「固定全景」，修改镜名与时长，保存拍摄清单和字幕，再点「生成 3D 分镜」。保留字幕间隔会多用镜头，详见[选段与时码规则](docs/ai.md#剧本工作室)。
3. **给台词留反应时间。** 选中林岚问起车票的镜头，在「镜头实验室」试播「缓慢逼近」。从「调色与景深」挑一个预设，拖动「对比原片」分界看清面罩和身后的霓虹灯。点「应用本镜」只更新当前镜头。「调色同步全片」会复制调色和景深设置，运镜调整只作用于当前镜头。
4. **交代连续性。** 在「连续性手册」填写全片风格、角色服装与道具、单镜动作。核对首尾帧，点击「复制本镜」或下载「全片脚本」。要把文字留在工程中，点「应用到工程」。这些说明写入视频提示词，人物走位仍需在取景器里确认。
5. **画出调度，再试声音。** 在「分镜画板」选首、中、尾帧，用箭头、画笔、矩形或文字标记视线和移动方向。可下载当前帧 PNG、首帧 ZIP 或分镜表 JPG。首帧 ZIP 只收首帧。画板标注另存于本机，需要交接时请导出图片。

### 样片剪辑台

「样片剪辑台」从当前三维工程逐镜取中帧，适合先试听对白、配乐和切点。点「重新取帧」可用最新分镜替换画面轨。要检查实际三维运镜，使用主工作台的「预演视频」。

- **剪画面。** 加入或替换 PNG、JPEG、WebP，拖动换序，调整时长、推拉或横移，选择硬切或叠化。样片最多 24 镜，每镜最多 15 秒。每镜字幕最多 240 字，长句自动分页并烧录到画面。播放时检查每页是否留够阅读时间。
- **对声音。** 导入本地音频，或点「试用节拍配乐」。拖动波形对齐起点，点「自动踩点」把附近切点向估算的重拍移动，单个切点最多调整 8 帧，总时长保持不变。听一遍对白尾音，再决定是否保留。
- **交样片。** 浏览器支持时可导出带声视频，也能分开下载无声视频与等长的 48 kHz 双声道 WAV。样片剪辑只在本页暂存，刷新前先导出。另存三维工程不会把样片音轨和外加图片打进分镜包。

## 拆一段参考片，试剪四个机位

想知道一场对话在谁开口时切镜，还是在听者抬头时切镜？先从参考片找出切点，再用自己的角色试两种剪法。

1. [打开自动拉片](https://lenspath-studio.rocky-boar-8571.chatgpt.site/#breakdown)。没有素材就试拆《雨夜接头》，浏览器会在本机生成 10 秒样片。也可选本地视频，指定最多 90 秒的片段，点「开始拉片」。
2. 在 24 fps 参考时间线上逐镜检查首尾帧。发现切早了，逐帧挪动切点。闪光造成误切就删除切点，漏掉反打就补一个。给镜头改名，补写动作，标景别，校正画面运动。填写主体和风格后，可逐镜复制提示词。
3. 点「套用节奏」，将前 12 镜的节奏带进三维分镜台，每镜最多 15 秒。可以撤销。想先研究一段单人动作，就选「本镜转白模」，从镜头开头取 0.5–15 秒，短于半秒的镜头需先调整切点。
4. 在三维分镜台选一镜，点[多机位](https://lenspath-studio.rocky-boar-8571.chatgpt.site/#multicam)。四路画面同步显示同一段表演。按空格播放，按 1–4 或点击画面切换机位，暂停后用左右方向键逐帧找切点。也可点「一键试剪」再改。应用后，人物沿用原镜走位，整个工程最多 12 镜。

### 把拆镜结果交给剪辑和 AI 视频制作

点「联系表 JPG」可快速查看首 6 镜。点「导出拉片包」可取得全部镜头，解压后保留文件夹结构。

| 文件 | 用法 |
| --- | --- |
| `sheet-01.jpg` 等 | 每页最多 6 镜，对照中帧、入点、时长、景别、画面运动和色板。绿色运动文字表示手动标注 |
| `frames/`、`storyboard.md` | 逐镜读脚本，按提示词把同一镜的 `first` 绑到 @图1、`last` 绑到 @图2，用 `mid` 核对动作过程 |
| `shots.csv` | 用电子表格筛选镜号、时长、色板、动作和提示词。文件采用带 BOM 的 UTF-8 编码 |
| `timeline.edl` | 在剪辑软件中按 CMX3600、24 fps 非丢帧导入视频轨，卷名 `LPREF001`，记录从 `01:00:00:00` 开始。重新链接原片，按首尾帧核对切点 |
| `analysis.json` | 回到「自动拉片」重选同名原片，点「载入笔记」继续编辑。拉片包含原片截图和文件名，不含源视频与声音 |

自动检测优先找硬切。快速运动、叠化或闪光会导致漏切或误切。画面左移描述的是像素内容往左移动，主体移动和相机运动都能造成这种结果。对白、动作含义和真实机位需人工判断。原片起点按零计，片段偏移已计入源时码，出点不含该帧。非 24 fps、可变帧率或带独立起始时码的素材，导入剪辑软件后需复核。

## 把动作视频变成能转动机位的白模

拍一段全身入镜的单人动作，试试同一个转身从正面和侧面看有什么差别。尽量固定摄影机，让手脚始终留在画面内，避开切镜与遮挡。

1. 点「视频转白模」，选择或拖入本机视频。优先尝试浏览器能解码的 H.264 MP4 或 VP9 WebM。播放到动作开始处，点「用当前帧」，再选取 0.5–15 秒，时长按 24 fps 对齐。动作采样条中绿色为检测，橙色为补帧。点「下一处补帧」逐段检查。
2. 点「提取动作」。浏览器每秒采样 12 次，5 秒得到 60 个采样时刻。左侧显示参考视频和检测点，右侧显示三维白模。点「对照播放」，拖动进度条对齐手脚落点，切到「侧面」或拖动白模查看纵深。
3. 需要原地表演时取消「保留位移」。这会锁住水平和前后平移，仍保留蹲起和估算的跳跃。切换「镜像」或三档平滑强度可用已检测的数据重新计算。
4. 点「动画 GLB」保存可播放的白模，或点「关节 JSON」保存 33 个关节点的轨迹。点「新建白模分镜」则把当前观察角度带入动作棚，生成一个同长度的固定机位镜头。可撤销回原工程。
5. 在分镜台按空格检查动作，重新布置机位、切换场景或导出 24 fps 预演。跨设备编辑请保存完整 ZIP。原始参考视频和声音不会进入分镜包，关节 JSON 需单独下载。

离线版内置姿态模型、运行库和 WebAssembly。在线版在提取动作时从本站加载并校验这些文件，视频在本机处理。单目估算容易把摄影机运动当成人物移动，快速转身和长时间遮挡可能造成抖动、脚滑或关节错位。白模用于排练动作与构图，无法还原原人物外貌、服装、精确步距或表情。详见[采样、坐标和模型来源](docs/ai.md#视频转白模)。

## 先看一场 24 秒的戏

点击左上角项目名，选择「示例 · 雨夜接头」，按空格播放。五镜共 576 帧，时间线按 24 fps 计。拖动进度条可以逐段检查。

| 时间 | 场面 | 试着修改 |
| --- | --- | --- |
| 0–5 秒 | 两人从天台两侧走近 | 在「走位」中切换起点和终点，拖动圆点调整停下时的间距 |
| 5–9 秒 | 林岚问车还会不会来 | 看画面边缘的肩膀有没有挡住说话人的面部 |
| 9–13 秒 | 周野回答 | 切回上一镜，比较两人的视线方向 |
| 13–18 秒 | 摄影机绕过两人并升高 | 在镜头中段改变焦距，比较加帧前后的背景透视 |
| 18–24 秒 | 两人走向远处 | 切成 9:16，检查转身时谁先离开画面 |

在「AI 分镜」点「写对白」，粘贴下面三行，点「生成正反打」。这会用两名说话人和新镜头替换当前调度，可撤销。

```text
林岚：车还会来吗？
周野：最后一班，去城外。
林岚：那就走吧。
```

这三句会排成 2 秒、3 秒、2 秒的三个镜头。逐镜修改时长，让切点对上实际表演。对白按镜头时长导出成字幕，预演视频不含配音或烧录字幕。

## 从预设到自定义机位

- **镜头**　拖动画面改变方位，滚轮改变距离。可选固定、推进、拉远、环绕、横移、升起。点「滑动变焦」试拍一次 32 → 80 mm、3.2 → 8 m 的同步后拉，观察目标平面大小与背景的变化。
- **关键帧**　按 K 建立首尾帧。拖到中间，再按 K 或调整镜头参数即可插帧。每镜最多 8 个关键帧，可分别改变焦距、距离、方位、仰俯和目标高度。选择基础运镜预设会清除这组关键帧。
- **走位**　每个工程最多 4 个角色。为每镜设置起点、终点和朝向，用「沿用上一镜落点」接续走位，用「跟随」让摄影机随角色移动。人物重叠、穿模和越轴需要手动检查。
- **镜头实验室**　12 种运镜预设覆盖推进、后拉、升降、环绕、滑动变焦等拍法。应用后替换当前镜头的摄影机关键帧，人物走位和台词保留。8 种画面预设含原色、琥珀、青橙、负片、银幕黑白、冷调、柔雾和微缩。11 项调节包括曝光、对比度、饱和度、色温、青橙分色、褪黑、暗角、颗粒、景深虚化、焦点偏移、焦平面倾斜。先调高虚化，再移动焦点比较前后景。双击滑杆可归零。
- **场景**　可在「霓虹天台」「海岸客厅」「星际回廊」「荒漠星门」「动作棚」间切换，逐镜指定日间、黄昏或月夜。天台积水会反射角色和灯牌，动作棚用一米网格辅助判断空间关系。画幅可选 16:9、2.39:1、9:16、1:1。
- **导入 GLB**　选择自带二进制数据的 GLB 2.0，单个文件最多 32 MiB。使用三角网格和内嵌 PNG 或 JPEG 贴图，导出时关闭 Draco、Meshopt 等压缩。若有动画，播放第一段。尺寸和复杂度限制见[模型载入代码](src/actors.js)。

想用文字试拍运镜，可打开「示例 · 荒星来信」，在「AI 分镜」的运镜模式输入下面这段，再点「生成分镜」。

> 黄昏，24mm 远景缓慢推进 5 秒；接着从侧面环绕人物 4 秒；最后用 85mm 正面特写定格 3 秒。

本地分类器判断景别和摄影机运动，数字、光线与对白调度由规则处理。一次最多生成 8 镜运镜或 12 镜对白。文字不会生成新的三维模型、角色表演或合成影像。参见[输入说明、算法与失败案例](docs/ai.md)。

## 切镜前检查连续性

点底部「连续性」（手机端显示取景框图标），再点提示跳到对应帧。切到竖屏后重新检查一次，画幅变化也会改变构图。

- 按 24 fps 逐帧检查头部和胸部位置。跟随模式检查目标角色。未跟随时，只有所有可见角色的头胸都出画才提示。
- 对比上镜最后一帧与下镜第一帧，提示超过 0.75 m 的走位跳变，并检查双人连线两侧的机位变化。越轴可能是有意安排，点击切点回看后再决定是否修改。
- 在面板里点当前镜的「全员入画」，尝试拉远摄影机或缩短焦距，让可见角色从头到脚留出余量。检查依据是站位和身高，无法判断前景遮挡、伸出的手臂和复杂模型的真实轮廓。

## 导出与继续编辑

**换设备或使用自带模型时，优先保存完整 ZIP。** 「项目资料库」在当前浏览器的 IndexedDB 中逐次保存工程版本和所用的外部 GLB。自动草稿和单独导出的 JSON 只记录模型标识。浏览器存储受可用空间和站点来源限制，清除网站数据会丢失本机版本。另存 ZIP 后，点击项目名 →「打开工程 · ZIP / JSON」读回 Lenspath 导出的原始包。请保留原包，重新压缩的 ZIP 可能无法识别。旧版 JSON 可直接打开。同一浏览器存有可用的旧版草稿时，项目菜单还会显示恢复入口。

| 需要什么 | 导出内容 |
| --- | --- |
| 交给剪辑 | 主工作台导出 24 fps 无声三维预演视频，长边 1280 或 1920 px。优先尝试 MP4/H.264，设备不支持时尝试 WebM/VP9。视频单独导出，未放入 ZIP |
| 试配乐或对白 | 样片剪辑台导出中帧和外加图片组成的样片，可带一条音轨及画面字幕，也可单独导出 WAV |
| 校对白 | 有台词时可导出 SRT。每句覆盖本镜时段，无台词的镜头保留时间间隔 |
| 交给三维师 | Blender 摄影机脚本。将自己导出的 `camera.py` 在 Blender 的 Scripting 工作区打开并运行，创建独立场景，含逐帧相机位置、旋转、焦距和剪切标记。布景、角色与灯光需另行准备 |
| 要一张定帧 | PNG 保存当前时刻，长边 1920 px。三分线、安全框等编辑辅助线不进入画面 |
| 留档或交接 | 完整分镜包内含 `project.json`、`storyboard.md`、`camera.py`、每镜首尾 PNG，以及用到的 GLB 和已有的 `dialogue.srt` |

在解压后的 `storyboard.md` 中查看每镜时码与提示词。首帧 `01.png` 对应 `@图1`，末帧 `01-end.png` 对应 `@图2`，取该镜结束前 1/24 秒的画面。需要在目标视频工具内自行绑定参考图。只导出 Markdown 时不含图片。

**常用键**　空格播放或暂停，← / → 切镜，K 开启或插入关键帧，G 切换三分线，S 切换安全框，F 放大预览，Ctrl/Cmd+Z 撤销，Ctrl/Cmd+S 保存 JSON。实时播放速度取决于设备，导出视频按时间线逐帧采样。

## English

Open [Lenspath Cut](https://lenspath-studio.rocky-boar-8571.chatgpt.site/?v=0.11.0#edit) for a 24 fps timeline with two picture tracks, two audio tracks and captions. Drop footage into the editor, split with S, drag to reorder and export an MP4 or WebM. Save the project ZIP before leaving the page. It includes all source files. Exchange source ranges with LosslessCut or export an HTML composition for HyperFrames.

Lenspath is an offline, browser-based 3D shot planner. Open the [live editor](https://lenspath-studio.rocky-boar-8571.chatgpt.site/) or unzip the [offline build](https://lenspath-studio.rocky-boar-8571.chatgpt.site/Lenspath-offline.zip). The interface is in Chinese. In v0.11.0, append `#studio` to open the workspace directly. Press Ctrl/Cmd+K to search for tools, Space to play, K for camera keys, G for thirds and S for safe areas. Drag to orbit and scroll to dolly. Watch the 14-second film on the home screen, then open its four-shot project. The alpine backdrop and the three home stills are original AI concept images. The two built-in characters now wear expedition gear, including in existing projects. Try the #tour 3D clip and the #optics focal length experiment, or open #finder for digital framing. Use O in a paused 3D shot to compare its composition with the last frame of the previous shot. In the editor, I and O mark a preview loop without trimming the exported video.

Open **剧本工作室** to import TXT, Markdown or SRT, bind actors and plan up to 12 shots. **镜头实验室** provides 12 editable moves, 8 looks including the neutral image, and 11 grading and focus controls. **连续性手册** carries the visual style, character and prop notes and per-shot action into prompts. Use **项目资料库** to keep local IndexedDB versions with their referenced GLB files.

Use **分镜画板** to annotate first, middle or last frames. **样片剪辑台** builds a separate animatic from mid-frame stills and your own images. Add audio, adjust cuts to beats and export video or WAV before refreshing. Your source media is processed locally.

In v0.3.0, open **自动拉片** to try a locally generated ten-second sample or analyze up to 90 seconds of your own footage. Review the cuts at 24 fps and add action notes. Download a ZIP with contact sheets, three stills per shot, Chinese prompts, CSV, a CMX3600 video EDL and `analysis.json`. Reopen the analysis with the same source file. The ZIP includes stills and the file name but excludes the source video and audio. Image movement and cuts are estimates.

Use **套用节奏** to carry up to 12 shots into the 3D planner, capped at 15 seconds per shot. Open **多机位** on a 3D shot, press Space, switch between synchronized views with 1–4 and apply the cut. The entire project can hold 12 shots.

Try the desert scene under the project menu, **示例 · 荒星来信**. Paste this into **AI 分镜** and select **生成分镜**.

> At dusk, 24mm wide shot, slowly push in for five seconds. Then circle around the explorer from the side for four seconds. Finally, 85mm front close-up, hold still for three seconds.

Two small classifiers infer framing and camera movement. **写对白** uses rules to stage a two-person conversation, one line per shot. Block up to four characters, import self-contained GLB files and set up to eight camera keys per shot. The editor renders the staged scene directly, without calling an AI video service.

Use **导出分镜 → 完整分镜包** for a portable ZIP with the project, referenced GLBs, first and last frames, Chinese prompts, Blender camera script and optional SRT. Reopen the original ZIP from the project menu. Drafts and standalone JSON only reference the models. Silent 24 fps MP4 or WebM previews are separate downloads and require matching WebCodecs support.

**视频转白模** turns a local, single-person video into an animated 3D mannequin. Select 0.5–15 seconds and click **提取动作**. Compare the 12 Hz pose track with the source, rotate the view and export an animated GLB or joint JSON. **新建白模分镜** opens the take in a neutral studio with a static camera. The bundled MediaPipe model runs locally. Single-camera depth and foot contact are estimates. The source video and audio stay out of the project ZIP.

## Build and test

Use Node.js 22.12+ and npm. The smoke test launches Google Chrome through Playwright.

```sh
# Unzip the v0.11.0 source archive first.
cd lenspath
npm ci
npm test
npm run build
npm run smoke
npm run studio
npm run editor
npm run design
npm run responsive
# Optional WebKit checks after installing Playwright WebKit
# BROWSER_ENGINE=webkit npm run responsive
node test/editMedia.js
npm run overview
npm run creation
npm run venues
npm run build:web
node test/workbench.js
```

Use `dist/index.html` for the single-file edition or serve `dist/web/` over HTTPS. For a hosted release, `node build.js --web --downloads` adds footer links to `Lenspath-offline.zip` and `Lenspath-source.zip`. Put those archives in `dist/web/` before publishing.

The first build downloads the [Pose Landmarker Lite float16 v1 weights](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) and [MediaPipe license](https://github.com/google-ai-edge/mediapipe/blob/v0.10.21/LICENSE). [build.js](build.js) checks their pinned SHA-256 digests. The WebAssembly loader and binary come from [@mediapipe/tasks-vision 0.10.21](https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.21).

For a disconnected build, install the locked dependencies first and provide verified copies of `pose_landmarker_lite.task` and `mediapipe-0.10.21-LICENSE` in `LENSPATH_POSE_CACHE` or the default `node_modules/.cache/lenspath`. Use a cache outside `node_modules` to survive a fresh `npm ci`.

Open `dist/index.html` directly. The runtime needs no model downloads. Motion capture uses WebAssembly and gzip decompression through `DecompressionStream`.

| Source | Responsibility |
| --- | --- |
| [director.js](src/director.js) | Training examples, classification, dialogue coverage and prompts |
| [screenplay.js](src/screenplay.js) | Script beats, cast bindings, SRT timing and shooting lists |
| [suite.js](src/suite.js) · [presets.js](src/presets.js) · [film.js](src/film.js) · [grade.js](src/grade.js) | Tool search, version library, continuity notes, camera rigs and depth-aware grading |
| [animatic.js](src/animatic.js) · [drawboard.js](src/drawboard.js) | Still-image editing, soundtracks and frame annotations |
| [model.js](src/model.js) | Project validation, camera interpolation, blocking and timeline |
| [check.js](src/check.js) | Frame-by-frame composition checks, cut continuity and group framing |
| [stage.js](src/stage.js) · [city.js](src/city.js) · [landscape.js](src/landscape.js) · [studio.js](src/studio.js) · [sets.js](src/sets.js) | Renderer, procedural locations and lighting |
| [actors.js](src/actors.js) · [explorer.js](src/explorer.js) | Character animation and GLB import |
| [reference.js](src/reference.js) · [analyze.js](src/analyze.js) · [shotpack.js](src/shotpack.js) | Reference cuts, image motion, contact sheets, prompts and edit lists |
| [multicam.js](src/multicam.js) | Synchronized camera views and live cuts |
| [capture.js](src/capture.js) · [detect.js](src/detect.js) · [track.js](src/track.js) · [mannequin.js](src/mannequin.js) | Video comparison, pose detection, motion recovery and animated GLB generation |
| [main.js](src/main.js) · [panel.js](src/panel.js) | Editing, stage controls, undo and drafts |
| [export.js](src/export.js) · [video.js](src/video.js) | Portable packages, subtitles, video encoding and Blender cameras |

See [contributing](CONTRIBUTING.md), [development tasks](TASKS.md), [permissions](AGENTS.md), [security](SECURITY.md) and [changelog](CHANGELOG.md).

## License

The creation tools bundle [Cropper.js](https://github.com/fengyuanchen/cropperjs) (MIT), [Color Thief](https://github.com/lokesh/color-thief) (MIT), [WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) (BSD-3-Clause) and [SortableJS](https://github.com/SortableJS/Sortable) (MIT). Their notices are embedded in both builds. [ComfyUI](https://github.com/Comfy-Org/ComfyUI) is an external tool. Lenspath writes API-format JSON without bundling ComfyUI or running inference.

Lenspath code is [MIT licensed](LICENSE). The single-file build includes third-party notices for [Three.js](https://github.com/mrdoob/three.js), [Tabler Icons](https://github.com/tabler/tabler-icons), [fflate](https://github.com/101arrowz/fflate), [mp4-muxer](https://github.com/Vanilagy/mp4-muxer), [webm-muxer](https://github.com/Vanilagy/webm-muxer) and [MediaPipe](https://github.com/google-ai-edge/mediapipe/tree/v0.10.21).
