import { frameTime } from './model.js'
export const button = (id, name, icon, display = true, cls = '') =>
  '<button id="ed' +
  id +
  '" class="' +
  cls +
  '" title="' +
  name +
  '" aria-label="' +
  name +
  '">' +
  (icon ? ICONS[icon] : '') +
  (display ? '<span>' + name + '</span>' : '') +
  '</button>'
export function panel() {
  return (
    '<div class="edApp">' +
    '<div class="edBar"><strong>' +
    ICONS.aperture +
    ' Lenspath <b>Cut</b></strong>' +
    '<input id="edTitle" aria-label="剪辑工程名称" maxlength="80" value="未命名剪辑">' +
    '<span class="edFlex"></span>' +
    button('New', '新建', 'plus') +
    button('Open', '打开', 'folder') +
    button('Save', '保存工程', 'device-floppy') +
    button('Export', '导出', 'file-export', true, 'edAccent') +
    button('Exit', '关闭剪辑', 'x', false) +
    '</div>' +
    '<div class="edWorkspace">' +
    '<div class="edLibrary" id="edBin"><div class="edHeader"><strong>素材库</strong><span id="edCount"></span><span class="edFlex"></span>' +
    button('Demo', '示例', 'player-play') +
    button('HideBin', '收起素材库', 'x', false, 'edCompact') +
    '</div>' +
    '<div class="edSourceTools">' +
    button('Import', '导入素材', 'upload', true, 'edLight') +
    button('Shots', '当前分镜', 'stack-2') +
    button('Sub', '导入字幕', 'text-caption') +
    '</div>' +
    '<div id="edShelf"></div><div class="edAux">' +
    button('Legacy', '样片剪辑', 'movie') +
    '</div></div>' +
    '<div class="edMonitor"><div class="edHeader"><div class="edReview" role="group" aria-label="区间预览，不影响导出">' +
    '<button id="edMarkIn" title="标记入点 (I)" aria-keyshortcuts="i"><kbd>I</kbd>入点</button>' +
    '<button id="edMarkOut" title="标记出点 (O)" aria-keyshortcuts="o"><kbd>O</kbd>出点</button>' +
    '<button id="edLoop" title="循环预览标记区间，未标记时循环选中片段">' +
    ICONS.repeat +
    '<span>循环预览</span></button>' +
    button('ClearLoop', '清除预览标记', 'x', false) +
    '</div><span class="edFlex" id="edCodec"></span>' +
    '<select id="edAspect" aria-label="成片画幅"><option>16:9</option><option>9:16</option><option>1:1</option></select>' +
    button('Still', '保存当前帧', 'camera', false) +
    '</div>' +
    '<div class="edStage"><canvas id="edCanvas" width="960" height="540" aria-label="成片预览"></canvas><button id="edEmpty" hidden>点击添加视频或图片</button></div>' +
    '<div class="edTransport"><span><b id="edTime">00:00:00</b> / <span id="edEnd"></span></span><div>' +
    button('Back', '前一帧', 'player-skip-back', false) +
    button('Play', '播放', 'player-play', false) +
    button('Forward', '后一帧', 'player-skip-forward', false) +
    '</div>' +
    '<span>' +
    button('Mute', '预览静音', 'volume', false) +
    button('Max', '全屏预览', 'maximize', false) +
    '</span></div></div>' +
    '<div class="edProperties" id="edProps"><div class="edHeader"><strong>片段属性</strong><span id="edKind"></span><span class="edFlex"></span>' +
    button('Reset', '重置效果', 'refresh', false) +
    button('HideProps', '收起片段属性', 'x', false, 'edCompact') +
    '</div><div id="edInspector"></div></div></div>' +
    '<div class="edTools">' +
    '<div class="edHistory" role="group" aria-label="历史和时间线缩放">' +
    button('Undo', '撤销', 'arrow-back-up', false) +
    button('Redo', '重做', 'arrow-forward-up', false) +
    '<i></i><span class="edFlex"></span>' +
    button('Magnet', '吸附', 'magnet', false) +
    button('ZoomOut', '缩小', 'minus', false) +
    '<input id="edZoom" type="range" min="0" max="100" value="0" aria-label="时间线缩放">' +
    button('ZoomIn', '放大', 'plus', false) +
    button('Fit', '适配时间线', 'focus-centered', false) +
    '</div><div class="edCuts" role="group" aria-label="剪辑工具">' +
    button('ShowBin', '素材', 'folder', true, 'edCompact') +
    button('Split', '分割', 'scissors') +
    button('Copy', '复制', 'copy') +
    button('Delete', '删除', 'trash') +
    button('Ripple', '波纹删除', 'arrows-horizontal') +
    button('Text', '字幕', 'typography') +
    button('ShowProps', '属性', 'adjustments-horizontal', true, 'edCompact') +
    '</div></div>' +
    '<div id="edScroll"><div id="edBoard"><div class="edRule"><div class="edLabel">时间线</div><div id="edRuler"></div></div><div id="edTracks"></div><div id="edNeedle"></div></div></div>' +
    '<div class="edStatus"><span id="edInfo" role="status"></span><span>I / O 入出点　空格 播放　S 分割　← → 逐帧　Shift + Delete 波纹删除</span></div>' +
    '</div><div id="edBusy" hidden role="status"><div><strong></strong><progress max="1"></progress>' +
    button('Cancel', '取消导出', 'x') +
    '</div></div>' +
    '<input id="edFiles" type="file" hidden multiple accept="video/*,audio/*,image/png,image/jpeg,image/webp,image/avif">' +
    '<input id="edPackInput" type="file" hidden accept=".zip"><input id="edSrt" type="file" hidden accept=".srt"><input id="edLLC" type="file" hidden accept=".llc,.json">'
  )
}
const range = (key, label, val, min, max, step, unit = '', factor = 1) =>
  '<label class="edRange">' +
  label +
  '<output>' +
  Number((val * factor).toFixed(2)) +
  unit +
  '</output><input type="range" aria-label="' +
  label +
  '" data-key="' +
  key +
  '" min="' +
  min +
  '" max="' +
  max +
  '" step="' +
  step +
  '" value="' +
  val +
  '" data-factor="' +
  factor +
  '" data-unit="' +
  unit +
  '"></label>'
const number = (id, label, value, min, max, step) =>
  '<label>' +
  label +
  '<input type="number" id="ed' +
  id +
  '" value="' +
  value +
  '" step="' +
  step +
  '" min="' +
  min +
  '" max="' +
  max +
  '"></label>'
const menu = (name, key, value, choices) =>
  '<label>' +
  name +
  '<select data-key="' +
  key +
  '">' +
  choices
    .map(
      ([k, text]) =>
        '<option value="' + k + '" ' + (value === k ? 'selected' : '') + '>' + text + '</option>',
    )
    .join('') +
  '</select></label>'
export function inspector(c, a) {
  if (!c) return '<p>在时间线上选中片段，可以调节时长、位置、速度和声音。</p>'
  const sub = c.track === 'T1',
    visual = c.track[0] === 'V'
  return (
    '<strong id="edClipTitle"></strong><small>' +
    frameTime(c.start / 24) +
    ' — ' +
    frameTime((c.start + c.frames) / 24) +
    '　' +
    c.frames +
    ' 帧</small>' +
    '<div class="edPair">' +
    number('Start', '起点 · 帧', c.start, 0, 7199, 1) +
    number('Duration', '时长 · 秒', +(c.frames / 24).toFixed(4), 0.041, 300, 'any') +
    '</div>' +
    (sub
      ? '<label>字幕内容<textarea id="edCaption" rows="3" maxlength="1800"></textarea></label><label>文字颜色<input data-key="color" type="color" value="' +
        c.color +
        '"></label>' +
        range('fontSize', '字号', c.fontSize, 1, 25, 0.5, '%')
      : '') +
    (a && a.type !== 'image'
      ? '<div class="edPair">' +
        number('Offset', '源入点 · 帧', +c.offset.toFixed(4), 0, a.frames - 1, 'any') +
        number('Speed', '速度 · 倍', c.speed, 0.25, 4, 'any') +
        '</div>'
      : '') +
    (visual
      ? '<h4>' +
        ICONS.video +
        '画面</h4><div class="edPair">' +
        menu('适配', 'fit', c.fit, [
          ['cover', '填满'],
          ['contain', '完整'],
        ]) +
        menu('色调', 'filter', c.filter, [
          ['none', '原色'],
          ['warm', '暖色'],
          ['cool', '冷色'],
          ['mono', '黑白'],
        ]) +
        '</div>' +
        range('scale', '缩放', c.scale, 0.1, 4, 0.01, '%', 100)
      : '') +
    (visual || sub
      ? range('x', '水平位置', c.x, 0, 1, 0.005, '%', 100) +
        range('y', '垂直位置', c.y, 0, 1, 0.005, '%', 100) +
        range('opacity', '不透明度', c.opacity, 0, 1, 0.01, '%', 100)
      : '') +
    (a?.audio
      ? '<h4>' +
        ICONS['wave-sine'] +
        '声音</h4>' +
        range('volume', '音量', c.volume, 0, 2, 0.01, '%', 100) +
        '<div class="edPair">' +
        (visual ? button('Separate', '分离音频', 'wave-sine') : '') +
        button('Silence', '剪除静音', 'scissors') +
        '</div>'
      : '') +
    '<h4>' +
    ICONS['arrows-horizontal'] +
    '过渡</h4><div class="edPair">' +
    number('FadeIn', '淡入 · 帧', c.fadeIn, 0, c.frames, 1) +
    number('FadeOut', '淡出 · 帧', c.fadeOut, 0, c.frames, 1) +
    '</div>' +
    (a && a.type !== 'image'
      ? '<h4>' + ICONS.movie + '源片段</h4>' + button('ImportLLC', '导入 LosslessCut 选段', 'file-import')
      : '')
  )
}
