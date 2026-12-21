# Changelog

## 0.11.0

- Replaced the old astronaut montage with a 14-second, four-shot glacier film and an original stereo score. From the player, open the editable camera moves in the new glacial lake set. Audio and final fades belong to the film.
- Redesigned both built-in explorers with layered outdoor outfits, wind-driven cloth and goggles. Projects using these built-in models now display the new designs. Imported GLB models are unchanged.
- Relit the rooftop, re-rendered the eight-second camera study and refreshed the venue and editor previews. Media URLs now change when the underlying file changes.

## 0.10.0

- Replaced the scroll-driven opening, decorative particles and two-step tool previews with a film workspace, stage filters and direct launch cards. The framing preview shares its crop with the finder. Existing section links and venue autoplay still work.
- Redesigned the 3D workspace, Cut, search, project library and tool windows for desktop and touch. Filter commands by production stage and keywords. Drag the grade comparison directly on the preview.
- Compare a paused shot with the last frame of the previous shot using O. This reference overlay stays out of exports and clears on playback or shot change.
- Review a clip or marked I/O range in a loop, including audio. The review range resets on edits and leaves the full export intact. Project formats and dependencies are unchanged.

## 0.9.0

- Added a phone home screen with four shortcuts, a landscape layout and controls that respect screen insets. The page retains the current section on rotation.
- Switch between storyboard, camera, blocking and editing from the 3D workspace dock. Drag to orbit or pinch to dolly. Wide windows retain the desktop controls.
- Pinch to zoom the Cut timeline, swipe to pan, and open the bin and properties next to the preview. Devices unable to decode the demo can edit a still storyboard instead.
- Improved touch and keyboard layouts across tool dialogs, including grading, shot cards and the viewfinder. Added `npm run responsive` for rotation and touch tests with Chrome or WebKit.

## 0.8.0

- Scroll through the front element of a cinema lens into a full-screen viewfinder. The transition reverses on scroll and switches to separate stills when reduced motion is enabled.
- Browse tools by production stage. Switch previews with the keyboard, compare grades with a wipe and explore the five sets without the page shifting vertically.
- Reworked the 3D workspace, command search, dialogs and Cut timeline to make more room for footage. Kept existing project formats and direct links.
- Added `npm run design` for offline and deployed browser checks.

## 0.7.0

- 新增多轨剪辑。支持视频、图片、原声、配乐、字幕、画中画、波形、拖动换序和逐帧裁切。原样片剪辑台保留在工具菜单。
- 支持变速、混音、剪除静音、SRT 读写、带素材的工程 ZIP、PNG 和 24 fps MP4 / WebM 导出。
- 适配 OpenCut Classic 的时间尺、缩放和吸附，接入 Mediabunny，增设 LosslessCut 选段交换与 HyperFrames 工程导出。

## 0.6.1

- The location carousel advances every four seconds while visible and wraps from the last location to the first. Touch, manual controls and a pause button keep the viewer in control. A reduced-motion preference disables autoplay by default.

## 0.6.0

- Plan a camera move on a still image or 3D frame with Cropper.js. Export a silent clip or the two crops with motion parameters.
- Extract a Color Thief palette, fit a bounded grade from a reference and export a 33³ sRGB LUT.
- Audition cuts on a WaveSurfer.js waveform and transfer the timing to the current project at 24 fps.
- Reorder shots with SortableJS or a keyboard, check continuity, duplicate shots and export contact sheets and handoff notes.
- Bind selected text, image and seed inputs in a ComfyUI API template and export per-shot JSON alongside rendered reference frames. No jobs are submitted.

## 0.5.0

- Three original concept plates, optional synthesized ambient sound, a pause control for the separate motion effects and reduced-motion support.
- Frame local stills in five aspect ratios. Save up to twelve crops per page session. Export clean JPEGs, a contact sheet and a Markdown shot log.
- Scrub the eight-second 3D shot in [arc.json](src/arc.json) with position and lens readouts. Compare three synchronized camera moves and per-take subject tracking. Apply one choice or export the first, middle and final frames as a 3×3 sheet.
- Compare six focal lengths at a fixed distance or constant subject scale in a real-time 3D scene. Transfer camera settings onto the current shot. Existing shots are undoable.
- Browser integration tests for the new tools run via `npm run overview` after a build.

## 0.4.0

- Enter through a responsive product overview with an original 14-second reel, an interactive color comparison and a scene gallery. Open `#studio` to bypass the overview. The hosted edition defers the pose engine until capture. The standalone edition works offline.

### From script to camera

- Import UTF-8 TXT, Markdown or SRT in the script workspace. Select beats across scenes, name shots, bind up to four on-screen actors and choose reverse shots, close coverage or a locked wide shot. Export a shooting list and edited subtitles. SRT input also supports selected cues at their source timestamps.
- Stage scenes in a coastal living room or an orbital corridor. The camera lab offers 12 editable moves, eight looks including neutral, and 11 controls for color and depth of field. Compare with the ungraded frame or sync the grade across shots.
- Keep project style, character and prop notes, and per-shot action with the project. The prompt generator includes these notes alongside the camera path and dialogue.

### Review, sound and storage

- Mark up first, middle and final frames with arrows, strokes, rectangles and text. Export individual PNGs, a first-frame ZIP or a JPEG storyboard.
- Assemble a separate animatic from 3D mid-frame stills and local images. Edit captions, timing and transitions, align cuts to estimated beats and export video or a stereo WAV. The animatic is held for the current page session.
- Save multiple local project versions and referenced GLBs in IndexedDB. Keep a separate full ZIP for backup or transfer. Board annotations and animatic media have their own exports.
- Open the workspace directly with `#studio` and find tools with Ctrl/Cmd+K. The generated cinema lens artwork on the home page is concept art. User footage, scripts and media are processed locally.

## 0.3.0

- Break down up to 90 seconds of local footage on a 24 fps grid. Review suggested cuts, image movement, palettes and first/middle/last frames. Add shot sizes, actions and consistent character and style notes.
- Export contact sheets, frame stills, Chinese prompts, CSV, a video-only CMX3600 EDL and a reloadable analysis. Source footage and audio stay out of the ZIP.
- Apply a shot rhythm to the current 3D cast or send a single shot to motion capture. Capture now accepts frame-aligned 0.5–15 second clips. The viewer marks detected and filled samples separately.
- Cut live between four synchronized views. Drag cuts, audition a first edit and return to the main timeline with camera and actor timing preserved. Version 2 projects can use frame-length shots and source trims. Use 0.3.0 or later to reopen these edits. Version 1 imports retain their original validation.

## 0.2.0

### Video to mannequin

- Added local single-person pose capture for 1–15 seconds of browser-decodable video. MediaPipe runs at 12 samples per second. Compare the reference with a 3D mannequin, scrub the clip and check the motion from the side.
- Added missing-frame interpolation, per-joint repair, smoothing, anatomical mirroring and optional travel. Depth and jump height are approximate. The source video and audio are excluded from the project.
- Added separate animated GLB and 33-landmark JSON downloads. The current viewing angle can become a static camera in a new single-shot project on a one-metre grid.
- The offline build embeds MediaPipe Tasks Vision 0.10.21, its WebAssembly runtime and Pose Landmarker Lite float16 v1. The build verifies cached or downloaded weights and the license notice against pinned hashes.

### Staging and camera work

- Added *雨夜接头*, a five-shot, 24-second scene on a neon rooftop. Reflections include staged characters. Rain, airborne traffic and built-in animation use the timeline clock.
- Added a four-character cast, per-shot start and end marks, heading controls, camera following and an option to carry the preceding shot’s end position forward.
- Added self-contained GLB 2.0 import with embedded PNG/JPEG textures and playback of the first animation clip. File, geometry, texture and animation limits apply.
- Added two to eight camera keyframes per shot with interpolation of focal length, distance, azimuth, elevation and target height. Added a dolly zoom preset and safe-area guides.
- Added a continuity panel that links to sampled framing problems, position jumps over 0.75 m at cuts and potential axis crossings. The current shot can be reframed to fit visible actors using their positions and heights. It does not test occlusion or mesh silhouettes.

### Planning and delivery

- Added rule-based shot/reverse-shot planning for two speakers, editable lines and timed SRT export. English duration words through fifteen are recognized before “second” and “seconds”. Out-of-range timings and focal lengths with explicit units can now display adjustment notes.
- Added silent 24 fps previews at 1280 or 1920 px on the long edge. Video support depends on the browser and available encoders. The editor probes MP4/H.264 first, then WebM/VP9.
- Added Blender Python export to a separate, camera-only scene with frame-by-frame position, orientation, focal length and timeline markers.
- Expanded the ZIP to include each shot’s first and last sampled frames, Markdown, project JSON, the camera script, referenced models and optional subtitles. The original ZIP can be reopened directly. Preview videos are exported separately.

### Compatibility

Version 1 JSON projects and available legacy drafts can be opened in the new editor. Version 2 JSON and browser drafts store references to imported meshes. Keep the original Lenspath ZIP to move the project and models together. Manual review is still needed for occlusion, blocking, timing and continuity.

## 0.1.0

The first public version focuses on one question — how will a camera instruction cut against the next one?

- A procedural desert, broken ring and suited explorer with a wind-driven scarf.
- Chinese and English camera notes interpreted locally using two small TF–IDF nearest-neighbor classifiers and parameter rules.
- Six camera moves, three lighting setups, four frame formats and an editable sequence with undo, redo and local drafts.
- Single-file offline build. Export start frames with shot prompts and an editable project in a ZIP file.
- Node tests for parsing and geometry plus a Chrome smoke test for rendering, export and re-import.

Known limits include a single location and character, approximated reflections, possible foreground occlusion and fixed paths for each move. Playback speed depends on the device. Video encoding is outside this version.
