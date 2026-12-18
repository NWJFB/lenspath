import { mountOpening, mountShowcase } from './opening.js'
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
const gallery = ['villa', 'orbital', 'city', 'desert', 'studio']
const titles = ['潮水退去以前', '越过晨昏线', '雨夜接头', '荒星来信', '动作排练']
const nav = [
  ['projection', '取景'],
  ['create', '创作工具'],
  ['features', '三维预演'],
  ['edit', '多轨剪辑'],
  ['venues', '片场'],
]
const groups = [
  [
    '前期',
    ['screenplay', '剧本工作室'],
    ['breakdown', '自动拉片'],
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
const launch = (id, text) =>
  '<button data-go="' + id + '" class="lpCta">' + text + ICONS['arrow-up-right'] + '</button>'
const details = (id, text) =>
  '<button data-go="' + id + '" class="lpDetail">' + text + ICONS['chevron-right'] + '</button>'
const mark = ICONS.aperture
const labs = [
  [
    'edit',
    '多轨剪辑',
    '把镜头剪成戏。',
    '拖动镜头换序，叠上字幕和画中画。听着原声调好配乐，直接导出成片。',
    'cut',
    'scissors',
  ],
  [
    'photomove',
    '照片运镜',
    '让照片动起来。',
    '选好起幅与落幅，试试缓缓推近、拉远或横移，给一张照片设计一段运镜。',
    'rain',
    'photo-edit',
  ],
  [
    'match',
    '参考图配色',
    '借一束光。',
    '从参考图提取颜色。对照原片和新色调，把喜欢的效果带回分镜，或导出调色 LUT。',
    'tide',
    'palette',
  ],
  [
    'musiccut',
    '音乐卡点',
    '剪在鼓点上。',
    '听着音乐，沿波形逐帧打点。把节拍变成切点，让分镜跟着音乐走。',
    'orbital',
    'wave-sine',
  ],
  [
    'shotwall',
    '分镜墙',
    '一眼看完全片。',
    '排好镜头顺序，复查走位。把每镜的首帧、中帧或尾帧排成一张联系表。',
    'multi',
    'layout-cards',
  ],
  [
    'workflow',
    'ComfyUI',
    '从分镜到工作流。',
    '导入你的 API 模板，一次打包每镜的首尾帧、提示词和独立的工作流文件。',
    'villa',
    'file-code',
  ],
]
const toolsPanel = [
  ['finish', '调色对照', '拖动画面中的分界线，看看拿掉色彩后，光影会把视线引到哪里。', '试试调色', 'villa'],
  ['screenplay', '剧本分镜', '贴进一段对白，选好演员和场景，在三维片场试一遍正反打。', '打开剧本', 'city'],
  [
    'breakdown',
    '自动拉片',
    '拆出参考片的切点，在联系表上对照每一镜的开场、转折和收尾。',
    '拆一段视频',
    'orbital',
  ],
  ['multicam', '多机位导演台', '同一个动作，四台摄影机同时跟拍。边看表演边切换机位。', '开始试剪', 'multi'],
  ['drawing', '分镜画板', '在画面上标出走位和运镜方向，把下一镜说清楚。', '标注分镜', 'desert'],
]
const eyebrow = (n, text) => '<div class="lpChapter"><span>' + n + '</span><i></i>' + text + '</div>'
const play =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="10.4"/><path d="M9.7 7.8 16.6 12l-6.9 4.2Z" fill="currentColor" stroke-linejoin="round"/></svg>'
function labMarkup() {
  return `<section id="create" aria-label="创作工具"><div class="lpWrap">
    <div class="labHead">${eyebrow('02', '创作工具')}<h2>让镜头接上故事。</h2></div>
    <div class="labScene" data-tool="edit">
      <img id="labPic" alt="" loading="lazy">
      <div class="labCopy" aria-live="polite"><h3></h3><p></p><button class="lpCta" id="labOpen"></button></div>
      <div class="labFrame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    </div>
    <div class="labRail"><div id="labPick" role="group" aria-label="切换创作工具">${labs.map(([id, name, , , , icon], i) => '<button data-tool="' + id + '" aria-pressed="' + !i + '">' + ICONS[icon] + name + '</button>').join('')}</div></div>
  </div></section>`
}
function template() {
  return `
 <nav class="lpNav" aria-label="Lenspath 导航">
  <div class="lpNavRow">
    <button id="lpTop" aria-label="Lenspath 首页">${mark}<span>Lenspath</span></button>
    <div class="lpNavMain">
     ${nav.map(([id, title]) => '<button data-go="' + id + '">' + title + '</button>').join('')}
     <button id="lpMore" aria-controls="lpLinks" aria-expanded="false">全部工具${ICONS['chevron-down']}</button>
    </div>
    <div class="lpNavRight">
     <button aria-label="查找功能" title="查找功能 (Ctrl + K)" data-go="tools">${ICONS.search}</button>
     <a aria-label="GitHub 开源仓库" href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">${ICONS['brand-github']}</a>
     <button data-go="studio" id="navStudio"><span>进入</span>工作台</button>
     <button id="lpHamburger" aria-controls="lpLinks" aria-expanded="false" aria-label="展开导航">${ICONS['menu-2']}</button>
    </div>
  </div>
  <div id="lpLinks" hidden>
   <div class="lpWrap"><div class="lpQuick">${nav
     .filter(([id]) => id !== 'edit')
     .map(([id, t]) => '<button data-go="' + id + '">' + t + '</button>')
     .join('')}</div>
    <div class="lpIndex">${directory()}</div>
   </div>
  </div>
 </nav>
 <button id="lpShade" hidden aria-label="收起导航" tabindex="-1"></button>
 <section id="lpHero" data-shot="eclipse" aria-label="Lenspath 影像工作室">
    <div id="opening">
       <div class="lensBody"><img id="lpGlass" alt="电影镜头的镜片、光圈与对焦环" fetchpriority="high" width="1672" height="941"><i></i></div>
       <div id="irisGate"><div id="heroLens"></div><canvas id="lpWeather" aria-hidden="true"></canvas></div>
    </div>
    <div class="lensIntro">
       <div class="lpWrap">
        <div class="introCopy">
         <p class="lpKicker">Lenspath 影像工作室</p>
         <h1>先看见，<br>再开拍<span class="irisStop">。</span></h1>
         <p class="introText">在浏览器里写剧本、预演三维运镜，<br>再把镜头剪成一部短片。</p>
         <p class="introBrief">写剧本，排机位，剪成片。</p>
         <div class="ctaRow">${launch('studio', '开始创作')}<button id="watchReel">${play} 观看影片</button></div>
        </div>
       </div>
       <div class="pocketRail" role="group" aria-label="快速开始">
        <button data-go="screenplay">${ICONS.script}写剧本</button>
        <button data-go="motion">${ICONS.video}视频转白模</button>
        <button data-go="edit">${ICONS.scissors}多轨剪辑</button>
        <button id="enterGate" data-go="projection"><span>向下取景</span>${ICONS['chevron-down']}</button>
       </div>
    </div>
    <div id="projection" aria-label="概念分镜放映">
      <div class="lpWrap projectionTitle">${eyebrow('01', '导演取景器')}<h2>把世界框进镜头。</h2></div>
      ${heroBar()}
    </div>
 </section>
 ${labMarkup()}
 <section class="lpBand lpProduct" id="features">
   <div class="lpWrap">
    ${eyebrow('03', '三维工作台')}
    <h2>开机前，先走一遍。</h2>
    <p>五个片场，十二种运镜。移动角色和相机，试出最合适的机位。</p>
    <div class="ctaRow">${launch('studio', '进入工作台') + details('venues', '浏览片场')}</div>
   </div>
   <button class="lpMonitor" data-go="studio" aria-label="打开三维分镜工作台">${art('editor', 'Lenspath 三维分镜工作台')}</button>
 </section>
 ${tourMarkup()}
 <section id="optics" aria-label="三维焦距演示"></section>
 <section class="lpBand lpMotion" id="motionFeature">
   <div class="lpWrap">${eyebrow('04', '视频转白模')}
    <h2>换个角度看动作。</h2>
    <p>从单人视频估算身体姿态，在三维片场重放，再挑一个新的拍摄角度。</p>
    <div class="ctaRow">${launch('motion', '提取动作') + details('multicam', '试试多机位')}</div></div>
    ${art('motion', '白色人偶从起跑到腾空再到落地的动作概念图')}
 </section>
 <section id="lpMosaic">
   <div class="lpWrap">
   ${eyebrow('05', '镜头工具')}
   <h2>细看每一帧。</h2>
   <div class="lpBench">
     <div class="benchMenu">${toolsPanel
       .map(
         ([key, title, desc, label], i) => `<div class="benchRow">
       <button class="benchToggle" aria-expanded="${i === 0}" aria-controls="bench${i}" data-show="${i}">${title}${ICONS.plus}</button>
       <div id="bench${i}" ${i ? 'hidden' : ''}><p>${desc}</p>${details(key, label)}</div>
     </div>`,
       )
       .join('')}</div>
     <div class="benchMedia">
       <div id="lpWipe">${art('villa', '暖色的海岸客厅')}${art('silver', '同机位黑白对照')}<b>${ICONS['arrows-exchange']}</b><input type="range" min="0" max="100" value="44" aria-label="拖动比较原色与黑白效果"></div>
       <button id="benchPicture" hidden><img alt="" loading="lazy"><svg viewBox="0 0 640 360" aria-hidden="true"><path d="M48 277 Q180 145 249 220 m-8 -34 14 37 -48 -1"/><ellipse cx="287" cy="202" rx="63" ry="96" transform="rotate(-13 287 202)"/></svg></button>
     </div>
   </div>
   </div>
 </section>
 <section id="venues" aria-label="选择三维片场">
    <div class="lpWrap">${eyebrow('06', '三维片场')}<h2>挑个片场，开拍。</h2></div>
   <div class="sceneReel">
     ${gallery.map((k, i) => '<div class="sceneFrame" data-place="' + k + '">' + art(k, venues[k]) + '<div><strong>' + venues[k] + '</strong><span>' + titles[i] + '</span><button data-scene="' + k + '">用这个片场</button></div></div>').join('')}
   </div>
   <div id="lpPage"><button aria-label="上一个片场" id="lpPrev">${ICONS['chevron-left']}</button>${gallery.map((k) => '<button aria-label="' + venues[k] + '" data-dot="' + k + '"></button>').join('')}<button aria-label="下一个片场" id="lpNext">${ICONS['chevron-right']}</button><button id="lpSceneToggle" aria-label="暂停片场轮播"></button></div>
 </section>
 <footer class="lpFooter"><div>
   <p>Lenspath 0.9 · 素材和草稿保存在当前设备。换设备时，请先保存工程包，在另一台设备上打开。三维预演需要 WebGL 2，视频导出取决于浏览器编码能力。单人动作由视频估算，快速运动和遮挡可能带来误差。首页镜头、取景三幕与白模为 AI 概念图，取景器模拟画面裁切。《天台回响》与片场展示来自 Lenspath 三维渲染。</p>
   <div class="lpIndex">${directory()}</div>
   <div class="lpLast"><span>Lenspath  ·  MIT License</span>${RELEASE_LINKS ? '<a download href="./Lenspath-offline.zip">下载离线版</a><a download href="./Lenspath-source.zip">本版源码</a>' : ''}<a href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">GitHub</a><button id="toTop">回到顶部</button></div>
 </div></footer>
 <dialog id="lpReel" aria-label="Lenspath 样片 晨昏线"><button aria-label="关闭影片">${ICONS.x}</button><video controls playsinline preload="none"></video></dialog>`
}
export function setupHome({ pause, apply, activate, get, close, notify }) {
  const home = $('home')
  home.innerHTML = template()
  $('lpGlass').src = GALLERY.optic
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const picks = [...$('labPick').children]
  function focusLab(button) {
    const [id, name, headline, description, key] = labs.find((item) => item[0] === button.dataset.tool)
    for (const b of picks) b.setAttribute('aria-pressed', String(b === button))
    const scene = home.querySelector('.labScene')
    scene.dataset.tool = id
    $('labPic').src = scenePicture(key)
    $('labPic').alt = id === 'edit' ? 'Lenspath 多轨剪辑界面截图，含视频、字幕和音频波形' : ''
    scene.querySelector('h3').textContent = headline
    scene.querySelector('p').textContent = description
    $('labOpen').textContent = id === 'workflow' ? '准备任务包' : '打开' + name
    $('labOpen').dataset.go = id
    $('labOpen').insertAdjacentHTML('beforeend', ICONS['arrow-up-right'])
    if (!reduce.matches && button === document.activeElement) {
      const timing = { duration: 520, easing: 'cubic-bezier(.2,.75,.2,1)' }
      scene.querySelector('.labCopy').animate(
        [
          { opacity: 0.15, transform: 'translateY(13px)' },
          { opacity: 1, transform: 'none' },
        ],
        timing,
      )
      $('labPic').animate(
        [
          { opacity: 0.1, translate: '2.5% 0' },
          { opacity: 1, translate: '0 0' },
        ],
        timing,
      )
    }
  }
  for (const button of picks) button.onclick = () => focusLab(button)
  focusLab(picks[0])
  $('heroLens').append($('heroArt').content.cloneNode(true))
  for (const img of home.querySelectorAll('[data-still]')) img.src = scenePicture(img.dataset.still)
  const sync = setupTheater(pause)
  const measure = mountOpening()
  adaptScreen(home)
  mountShowcase(toolsPanel, scenePicture)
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
    if (!video.src) video.src = REEL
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
    openMenu(false)
    if (id === 'film') return play()
    const editing = Object.hasOwn(tools, id)
    if (write && location.hash !== '#' + id) history.pushState(null, '', '#' + id)
    if (!editing) pause()
    document.body.classList.toggle('atHome', !editing)
    home.hidden = editing
    if (!editing) measure()
    if (editing) {
      window.scrollTo(0, 0)
      activate()
      if (tools[id]) $(tools[id]).click()
      if (id !== 'studio') history.replaceState(null, '', '#studio')
    } else {
      const el = [
        'projection',
        'create',
        'venues',
        'features',
        'tour',
        'optics',
        'motionFeature',
        'lpMosaic',
      ].includes(id)
        ? $(id)
        : null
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
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          e.target.classList.add('revealed')
          observer.unobserve(e.target)
        }
    },
    { threshold: 0.06 },
  )
  for (const el of home.querySelectorAll(
    '.lpBand .lpWrap,.lpMonitor,#motionFeature>img,.labHead,.labScene,.labRail,#lpMosaic .lpWrap,#venues .lpWrap,.tourFrame,.tourTitle',
  )) {
    el.classList.add('willReveal')
    observer.observe(el)
  }
  const wipe = $('lpWipe')
  wipe.querySelector('input').oninput = (e) => wipe.style.setProperty('--wipe', e.target.value + '%')
  mountVenueReel($('venues'))
  return {
    ready() {
      initialized = true
      route(location.hash.slice(1), false)
    },
  }
}
