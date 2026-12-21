import { adaptScreen } from './screen.js'
import { mountVenueReel } from './venueReel.js'
import { setupTakes } from './takes.js'
import { setupTheater, heroBar, tour, tourMarkup } from './theater.js'
import { mountOptics } from './optics.js'
import { applyOptics } from './opticalShot.js'
import { venues } from './film.js'
import { sampleProject } from './presets.js'
import { scenePicture } from './suite.js'

const $ = (id) => document.getElementById(id)
const tools = {
  edit: 'openEdit',
  photomove: 'openPhotoMove',
  match: 'openMatch',
  musiccut: 'openMusicCut',
  shotwall: 'openShotWall',
  workflow: 'openWorkflow',
  studio: null,
  takes: 'openTakes',
  finder: 'openFinder',
  screenplay: 'openScript',
  breakdown: 'openRef',
  motion: 'openLab',
  multicam: 'openMulti',
  finish: 'openFinish',
  drawing: 'openDraw',
  notes: 'openNotes',
  animatic: 'openAnimatic',
  library: 'openShelf',
  help: 'help',
  tools: 'openSearch',
}
const gallery = ['glacier', 'orbital', 'city', 'villa', 'desert', 'studio']
const titles = ['晨昏线', '越过晨昏线', '雨夜接头', '潮水退去以前', '荒星来信', '动作排练']
const nav = [
  ['overview', '创作首页'],
  ['studio', '三维工作台'],
  ['edit', '多轨剪辑'],
  ['venues', '片场'],
]
const groups = [
  [
    '前期',
    ['screenplay', '剧本工作室'],
    ['breakdown', '自动拉片'],
    ['shotwall', '分镜墙'],
    ['notes', '连续性手册'],
    ['drawing', '分镜画板'],
  ],
  [
    '拍摄',
    ['finder', '导演取景器'],
    ['tour', '一镜三拍'],
    ['optics', '焦距实验'],
    ['motion', '视频转白模'],
    ['multicam', '多机位导演台'],
  ],
  [
    '后期',
    ['match', '参考图配色'],
    ['finish', '镜头实验室'],
    ['edit', '多轨剪辑'],
    ['animatic', '分镜样片'],
    ['musiccut', '音乐卡点'],
  ],
  [
    '项目',
    ['studio', '三维工作台'],
    ['library', '本机资料库'],
    ['photomove', '照片运镜'],
    ['workflow', '制作任务包'],
    ['help', '操作指南'],
  ],
]
const directory = () =>
  groups
    .map(
      ([title, ...items]) =>
        '<div><strong>' +
        title +
        '</strong>' +
        items.map(([id, name]) => '<button data-go="' + id + '">' + name + '</button>').join('') +
        '</div>',
    )
    .join('')
const art = (k, alt) => '<img data-still="' + k + '" loading="lazy" alt="' + alt + '">'

const collections = {
  常用: [
    ['screenplay', '剧本分镜', '拆分场次，生成镜头表'],
    ['studio', '三维预演', '摆机位，排走位'],
    ['motion', '视频转白模', '提取单人动作'],
    ['edit', '多轨剪辑', '剪画面，配声音'],
  ],
  前期: [
    ['breakdown', '自动拉片', '从参考片提取关键帧', 'city'],
    ['drawing', '分镜画板', '在画面上标记运动方向', 'desert'],
    ['shotwall', '分镜墙', '检查镜头之间的衔接', 'villa'],
    ['notes', '连续性手册', '记录跨镜头的细节', 'orbital'],
  ],
  拍摄: [
    ['finder', '导演取景器', '试画幅与焦距', 'tide'],
    ['takes', '一镜三拍', '比较三条运镜路线', 'arc'],
    ['multicam', '多机位导演台', '为同一幕切换视角', 'multi'],
    ['photomove', '照片运镜', '用起落幅设计运动', 'rain'],
  ],
  后期: [
    ['match', '参考图配色', '提取色调与导出 LUT', 'villa'],
    ['finish', '镜头实验室', '调色与景深对照', 'city'],
    ['musiccut', '音乐卡点', '对着波形标节拍', 'orbital'],
    ['workflow', '制作任务包', '整理镜头与制作清单', 'desert'],
  ],
}
const template = () => `
 <nav class="lpNav" aria-label="Lenspath 导航">
  <div class="lpNavRow">
    <button id="lpTop" aria-label="Lenspath 首页">${ICONS.aperture}<span>Lenspath</span></button>
    <div class="lpNavMain">
     ${nav.map(([id, title]) => '<button data-go="' + id + '">' + title + '</button>').join('')}
     <button id="lpMore" aria-controls="lpLinks" aria-expanded="false">全部工具${ICONS['chevron-down']}</button>
    </div>
    <div class="lpNavRight">
     <button aria-label="查找功能" title="查找功能 (Ctrl + K)" data-go="tools">${ICONS.search}<kbd>Ctrl K</kbd></button><button data-go="library" aria-label="我的项目">${ICONS.folder}<span>我的项目</span></button>
     <a aria-label="GitHub 开源仓库" href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">${ICONS['brand-github']}</a>
     <button id="lpHamburger" aria-controls="lpLinks" aria-expanded="false" aria-label="展开导航">${ICONS['menu-2']}</button>
    </div>
  </div>
  <div id="lpLinks" hidden>
   <div class="lpWrap"><div class="lpQuick">${nav

     .map(([id, t]) => '<button data-go="' + id + '">' + t + '</button>')
     .join('')}</div>
    <div class="lpIndex">${directory()}</div>
   </div>
  </div>
 </nav>
 <button id="lpShade" hidden aria-label="收起导航" tabindex="-1"></button>

 <section id="lpHero" data-shot="crossing" aria-label="Lenspath 影像创作工作室">
  <div id="projection">
   <div id="heroLens"><div id="heroMatte"></div></div>
   <div class="lensIntro">
    <p class="signal">影像创作工作室</p>
    <h1>把故事，<br>变成镜头<span>。</span></h1>
    <p>从剧本分镜、三维预演，到多轨剪辑。</p>
    <div><button data-go="studio">进入工作台${ICONS['arrow-up-right']}</button>
    <button id="watchReel">${ICONS['player-play']}播放样片</button></div>
   </div>
   <div id="framings" hidden>
     ${['16:9', '9:16', '2.39:1', '1:1'].map((r) => '<button data-ratio="' + r + '">' + r + '</button>').join('')}
     <button id="exitGate" aria-label="关闭画幅预览">${ICONS.x}</button>
   </div>
   ${heroBar()}
   <div class="pocketRail">
    <button data-go="screenplay">${ICONS.script}剧本分镜</button>
    <button data-go="motion">${ICONS['user-plus']}视频转白模</button>
    <button data-go="edit">${ICONS.scissors}多轨剪辑</button>
   </div>
  </div>
 </section>
 <section id="create" class="lpWrap">
   <div class="sectionTitle"><h2>创作工具</h2><div id="steps" role="group" aria-label="创作阶段">
   ${Object.keys(collections)
     .map((name) => '<button>' + name + '</button>')
     .join('')}</div></div>
   <div id="toolGrid"></div>
 </section>
 <section id="venues" aria-label="选择三维片场">
    <div class="lpWrap sectionTitle"><h2>三维片场</h2><button data-go="library">我的项目${ICONS['chevron-right']}</button></div>
   <div class="sceneReel">
     ${gallery.map((k, i) => '<div class="sceneFrame" data-place="' + k + '">' + art(k, venues[k]) + '<div><strong>' + venues[k] + '</strong><span>' + titles[i] + '</span><button data-scene="' + k + '">用这个片场</button></div></div>').join('')}
   </div>
   <div id="lpPage"><button aria-label="上一个片场" id="lpPrev">${ICONS['chevron-left']}</button>${gallery.map((k) => '<button aria-label="' + venues[k] + '" data-dot="' + k + '"></button>').join('')}<button aria-label="下一个片场" id="lpNext">${ICONS['chevron-right']}</button><button id="lpSceneToggle" aria-label="暂停片场轮播"></button></div>
 </section>
 ${tourMarkup()}<section id="optics" aria-label="三维焦距演示"></section>
 <footer class="lpFooter"><div>
   <p>Lenspath 0.11 · 素材和草稿保存在当前设备。换设备时，请先保存工程包，在另一台设备上打开。三维预演需要 WebGL 2，视频导出取决于浏览器编码能力。单人动作由视频估算，快速运动和遮挡可能带来误差。首页取景图与常用工具插图为 AI 概念图，取景器模拟画面裁切。《晨昏线》和《天台回响》由三维工程渲染，冰川远山为 AI 绘制的背景。</p>

   <div class="lpLast"><span>Lenspath  ·  MIT License</span>${RELEASE_LINKS ? '<a download href="./Lenspath-offline.zip">下载离线版</a><a download href="./Lenspath-source.zip">本版源码</a>' : ''}<a href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">GitHub</a><button id="toTop">回到顶部</button></div>
 </div></footer>
 <dialog id="lpReel" aria-label="Lenspath 样片 晨昏线"><button aria-label="关闭影片">${ICONS.x}</button><video controls playsinline preload="none"></video><div><span>晨昏线 · 4 镜</span><button data-scene="glacier">打开分镜工程 ${ICONS['arrow-up-right']}</button></div></dialog>`
export function setupHome({ pause, apply, activate, get, close, notify }) {
  const home = $('home')
  home.innerHTML = template()
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')

  const steps = [...$('steps').children]
  const grid = $('toolGrid')
  grid.style.setProperty('--kits', 'url("' + GALLERY.kits + '")')
  function showStep(step) {
    for (const b of steps) b.setAttribute('aria-pressed', b === step)
    grid.innerHTML = collections[step.textContent]
      .map(
        ([id, name, hint, key]) =>
          `<button data-go="${id}">${key ? art(key, '') : '<i></i>'}
       <strong>${name}</strong><span>${hint}</span>${ICONS['arrow-up-right']}</button>`,
      )
      .join('')
    for (const img of grid.querySelectorAll('img')) img.src = scenePicture(img.dataset.still)
  }
  for (const step of steps) step.onclick = () => showStep(step)
  showStep(steps[0])
  $('heroLens').append($('heroArt').content.cloneNode(true))
  for (const img of home.querySelectorAll('[data-still]')) img.src = scenePicture(img.dataset.still)
  const sync = setupTheater(pause)
  adaptScreen(home)
  const syncFilm = tour((p, compare) => {
    const use = (next) => {
      route('studio')
      apply(next, 0)
    }
    if (!compare) return use(p)
    const stage = get().stage
    stage?.setProject(p)
    setupTakes({
      pause,
      notify,
      close,
      example: true,
      get: () => ({ project: p, index: 0, stage }),
      apply: use,
    })()
  })
  const refreshMedia = () => {
    sync()
    syncFilm()
  }
  document.addEventListener(
    'toggle',
    (e) => {
      if (e.target.tagName === 'DIALOG') refreshMedia()
    },
    true,
  )
  mountOptics($('optics'), (lens, mode) => {
    const { project, index } = get()
    const next = applyOptics(project, index, lens, mode)
    route('studio')
    apply(next, index)
  })
  const menu = $('lpHamburger'),
    more = $('lpMore'),
    links = $('lpLinks')
  function openMenu(active) {
    if (links.hidden === !active) return
    menu.setAttribute('aria-expanded', active)
    more.setAttribute('aria-expanded', active)
    menu.setAttribute('aria-label', active ? '收起导航' : '展开导航')
    links.hidden = $('lpShade').hidden = !active
    if (active) links.scrollTop = 0
    menu.innerHTML = ICONS[active ? 'x' : 'menu-2']
  }
  menu.onclick = more.onclick = () => openMenu(links.hidden)
  $('lpShade').onclick = () => openMenu(false)
  document.addEventListener('focusin', (e) => {
    if (!links.hidden && !e.target.closest('.lpNav')) openMenu(false)
  })
  // A phone's URL bar can resize the window while the tool list is scrolling.
  matchMedia('(max-width: 950px)').addEventListener('change', () => openMenu(false))
  const reel = $('lpReel'),
    video = reel.querySelector('video')
  function play() {
    if (!video.src) {
      video.poster = GALLERY.glacier
      video.src = GALLERY.reel
    }
    reel.showModal()
    video.currentTime = 0
    video.play().catch(() => {})
  }
  reel.querySelector('button').onclick = () => reel.close()
  reel.onclose = () => video.pause()
  $('watchReel').onclick = play
  let initialized = false
  function route(id, write = true) {
    if (!initialized) return
    if (id !== 'projection' && !$('framings').hidden) $('exitGate').click()
    openMenu(false)
    if (id === 'film') return play()
    const editing = Object.hasOwn(tools, id)
    if (write && location.hash !== '#' + id) history.pushState(null, '', '#' + id)
    if (!editing) pause()
    document.body.classList.toggle('atHome', !editing)
    home.hidden = editing

    if (editing) {
      window.scrollTo(0, 0)
      activate()
      if (tools[id]) $(tools[id]).click()
      if (id !== 'studio') history.replaceState(null, '', '#studio')
    } else {
      if (['features', 'motionFeature', 'lpMosaic', 'lab'].includes(id)) {
        id = 'create'
        showStep(steps[0])
      }
      const el = ['projection', 'create', 'venues', 'tour', 'optics'].includes(id) ? $(id) : null
      if (id === 'projection' && $('framings').hidden) $('enterGate').click()
      if (el)
        el.scrollIntoView({
          behavior: reduce.matches || !write ? 'instant' : 'smooth',
        })
      else window.scrollTo(0, 0)
    }
  }
  home.onclick = (e) => {
    const b = e.target.closest('button')
    if (!b) return
    if (b.dataset.go) route(b.dataset.go)
    if (b.dataset.scene) {
      if (reel.open) reel.close()
      route('studio')
      apply(sampleProject(b.dataset.scene), 0)
    }
  }
  $('homeBtn').onclick = () => route('overview')
  $('toTop').onclick = $('lpTop').onclick = () => route('overview')
  addEventListener('hashchange', () => {
    for (const d of document.querySelectorAll('dialog[open]')) d.close()
    route(location.hash.slice(1), false)
  })
  addEventListener('keydown', (e) => {
    if (!document.body.classList.contains('atHome') || reel.open) return
    if (e.key === 'Escape' && !links.hidden) {
      openMenu(false)
      ;(menu.offsetWidth ? menu : more).focus()
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      route('tools')
    }
  })
  mountVenueReel($('venues'))
  return {
    ready() {
      initialized = true
      route(location.hash.slice(1), false)
    },
  }
}
