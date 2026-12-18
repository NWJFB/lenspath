import { setupTakes } from './takes.js'
import { setupTheater, heroBar, tour, tourMarkup } from './theater.js'
import { mountOptics } from './optics.js'
import { applyOptics } from './opticalShot.js'
import { venues } from './film.js'
import { sampleProject } from './presets.js'
import { scenePicture } from './suite.js'

const $ = (id) => document.getElementById(id)
const tools = {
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
  ['#studio', '工作台'],
  ['#screenplay', '剧本'],
  ['#tour', '一镜三拍'],
  ['#optics', '焦距实验'],
  ['#motion', '视频转白模'],
  ['#finish', '调色'],
  ['#animatic', '剪辑'],
  ['#venues', '片场'],
  ['#library', '资料库'],
]
const art = (k, alt) => '<img data-still="' + k + '" loading="lazy" alt="' + alt + '">'
const launch = (id, text) => '<button data-go="' + id + '" class="lpCta">' + text + '</button>'
const details = (id, text) => '<button data-go="' + id + '" class="lpCta outline">' + text + '</button>'
const mark = ICONS.aperture
const play =
  '<svg viewBox="0 0 22 22" fill="currentColor" aria-hidden="true"><path d="M7 4Q6 3.5 6 5V17Q6 18.5 7.6 17.6L17 12Q18.5 11 17 10Z"/></svg>'
const center = (title, sub, buttons) =>
  '<div class="lpCopy"><h2>' +
  title +
  '</h2><p>' +
  sub +
  '</p><div class="ctaRow">' +
  buttons +
  '</div></div>'
function template() {
  return `
 <nav class="appleNav" aria-label="Lenspath 导航">
   <div>
     <button id="lpTop" aria-label="Lenspath 首页">${mark}<span>Lenspath</span></button>
     <div id="lpLinks">${nav.map(([url, title]) => '<button data-go="' + url.slice(1) + '">' + title + '</button>').join('')}</div>
     <span class="navGrow"></span>
     <button aria-label="查找功能" data-go="tools">${ICONS.search}</button>
     <a aria-label="GitHub 开源仓库" href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">${ICONS['brand-github']}</a>
     <button id="lpHamburger" aria-expanded="false" aria-label="展开导航">${ICONS['menu-2']}</button>
   </div>
 </nav>
 <div id="lpHero" data-shot="eclipse">
    <div id="heroLens"></div>
    <canvas id="lpWeather" aria-hidden="true"></canvas>
    <div class="lpCopy">
      <h1>Lenspath</h1>
      <p>把剧本，拍成会动的分镜。</p>
      <div class="ctaRow">${launch('studio', '开始创作')}<button class="lpCta outline" id="watchReel">${play} 观看影片</button></div>
    </div>
    ${heroBar()}
 </div>
 ${tourMarkup()}
 <section id="optics" aria-label="三维焦距演示"></section>
 <div class="lpBand lpMotion" id="motionFeature">
   ${center('视频转白模', '让动作，换个角度再来一次。', launch('motion', '提取动作') + details('multicam', '试试多机位'))}
   ${art('motion', '白色人偶从起跑到腾空再到落地的动作概念图')}
 </div>
 <div class="lpBand lpProduct" id="features">
   ${center('3D 运镜分镜台', '五个片场，十二种运镜。你来掌镜。', launch('studio', '进入工作台') + details('venues', '浏览片场'))}
   <button class="lpLaptop" data-go="studio" aria-label="打开三维分镜工作台"><span>${art('editor', 'Lenspath 实际工作台截图')}</span><b></b></button>
 </div>
 <div id="lpMosaic">
   <div class="lpTile paper">
    ${center('剧本工作室', '一场对白，排出一组镜头。', launch('screenplay', '打开剧本') + details('notes', '连续性手册'))}
    <div class="scriptStack" aria-hidden="true"><div></div><div></div><div>
      <small>03　　外景　天台　夜</small>
      <b>末班车</b>
      <span>雨幕中，两个人从天台两侧走近。</span>
      <em>林岚</em><span>你听见了吗？</span><em>周野</em><span>是末班车。</span>
    </div><div>${art('city', '')}</div></div>
   </div>
   <div class="lpTile black film">
    ${center('自动拉片', '逐镜拆解，留住关键的每一帧。', launch('breakdown', '拆一段视频'))}
    <div class="lpFilm">${['orbital', 'city', 'desert', 'villa', 'studio', 'orbital'].map((k) => art(k, venues[k])).join('')}</div>
   </div>
   <div class="lpTile black rig">
    ${center('多机位导演台', '四路同拍，一次表演。', launch('multicam', '开始试剪'))}
    <button class="lpPad" data-go="multicam" aria-label="进入四机位导演台">${art('multi', '导演台实际界面，四路机位同步预览')}</button>
   </div>
   <div class="lpTile lookTile">
    ${center('镜头实验室', '调色，景深，光影随你。', launch('finish', '试试调色'))}
    <div id="lpWipe">${art('villa', '暖色的海岸客厅')}${art('silver', '同机位黑白对照')}<b>${ICONS['arrows-exchange']}</b><input type="range" min="0" max="100" value="44" aria-label="拖动比较原色与黑白效果"></div>
   </div>
   <div class="lpTile pen">
    ${center('分镜画板', '画出走位，说清机位。', launch('drawing', '标注分镜'))}
    <div class="drawClip">${art('desert', '荒星场景画面标注示例')}<svg viewBox="0 0 640 360" aria-hidden="true"><g fill="none" stroke="#ffcc42" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"><path d="M48 277 Q180 145 249 220 m-8 -34 14 37 -48 -1"/><ellipse cx="287" cy="202" rx="63" ry="96" transform="rotate(-13 287 202)"/></g></svg></div>
   </div>
   <div class="lpTile black music">
    ${center('样片剪辑台', '配上音乐，找到镜头的节奏。', launch('animatic', '开始剪辑') + details('film', '观看影片'))}
    <div class="lpTimeline"><div>${['city', 'orbital', 'desert'].map((k) => art(k, venues[k])).join('')}</div><div>${Array.from({ length: 112 }, (_, i) => '<i style="height:' + Math.round(13 + 70 * Math.abs(Math.sin(i * 0.21) * Math.cos(i * 1.4))) + '%"></i>').join('')}</div><s></s></div>
   </div>
 </div>
 <section id="venues" aria-label="选择三维片场">
   <h2>挑个片场，开拍。</h2>
   <div class="sceneReel">
     ${gallery.map((k, i) => '<div class="sceneFrame" data-place="' + k + '">' + art(k, venues[k]) + '<div><strong>' + venues[k] + '</strong><span>' + titles[i] + '</span><button data-scene="' + k + '">用这个片场</button></div></div>').join('')}
   </div>
   <div id="lpPage"><button aria-label="上一个片场" id="lpPrev">${ICONS['chevron-left']}</button>${gallery.map((k) => '<button aria-label="' + venues[k] + '" data-dot="' + k + '"></button>').join('')}<button aria-label="下一个片场" id="lpNext">${ICONS['chevron-right']}</button></div>
 </section>
 <footer class="lpFooter"><div>
   <p>Lenspath 0.5 · 浏览器本地处理。三维预演需要 WebGL 2，视频导出取决于浏览器编码能力。推荐使用最新版桌面 Chrome 或 Edge。单人动作由视频估算，快速运动和遮挡可能带来误差。首页三幕与白模为 AI 概念图，取景器模拟画面裁切。《天台回响》与片场展示来自 Lenspath 三维渲染。</p>
   <div class="lpFootGrid">${[
     ['项目', ['studio', '工作台'], ['finder', '导演取景器'], ['library', '本机资料库'], ['venues', '片场']],
     ['前期', ['screenplay', '剧本工作室'], ['breakdown', '自动拉片'], ['notes', '连续性手册']],
     [
       '预演',
       ['takes', '一镜三拍'],
       ['motion', '视频转白模'],
       ['multicam', '多机位'],
       ['drawing', '分镜画板'],
     ],
     ['后期', ['finish', '镜头实验室'], ['animatic', '样片剪辑台'], ['help', '操作指南']],
   ]
     .map(
       ([t, ...links]) =>
         '<div><strong>' +
         t +
         '</strong>' +
         links.map(([k, v]) => '<button data-go="' + k + '">' + v + '</button>').join('') +
         '</div>',
     )
     .join('')}</div>
   <div class="lpLast"><span>Lenspath  ·  MIT License</span>${RELEASE_LINKS ? '<a download href="./Lenspath-offline.zip">下载离线版</a><a download href="./Lenspath-source.zip">本版源码</a>' : ''}<a href="https://github.com/NWJFB/lenspath" target="_blank" rel="noopener noreferrer">GitHub</a><button id="toTop">回到顶部</button></div>
 </div></footer>
 <dialog id="lpReel" aria-label="Lenspath 样片 晨昏线"><button aria-label="关闭影片">${ICONS.x}</button><video controls playsinline preload="none"></video></dialog>`
}
export function setupHome({ pause, apply, activate, get, close, notify }) {
  const home = $('home')
  home.innerHTML = template()
  $('heroLens').append($('heroArt').content.cloneNode(true))
  for (const img of home.querySelectorAll('[data-still]')) img.src = scenePicture(img.dataset.still)
  const sync = setupTheater(pause)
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
  const menu = $('lpHamburger')
  function openMenu(active) {
    menu.setAttribute('aria-expanded', active)
    $('lpLinks').classList.toggle('show', active)
    menu.innerHTML = ICONS[active ? 'x' : 'menu-2']
  }
  menu.onclick = () => openMenu(menu.getAttribute('aria-expanded') !== 'true')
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
  let initialized = false,
    slide = 0
  function route(id, write = true) {
    if (!initialized) return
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
      const el = ['venues', 'features', 'tour', 'optics', 'motionFeature', 'lpMosaic'].includes(id)
        ? $(id)
        : null
      if (el)
        el.scrollIntoView({
          behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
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
    if (e.key === 'Escape') openMenu(false)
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
  for (const el of home.querySelectorAll('.lpBand,.lpTile,#venues,.tourFrame,.tourTitle')) {
    el.classList.add('willReveal')
    observer.observe(el)
  }
  const wipe = $('lpWipe')
  wipe.querySelector('input').oninput = (e) => wipe.style.setProperty('--wipe', e.target.value + '%')
  const track = home.querySelector('.sceneReel')
  const dots = [...home.querySelectorAll('[data-dot]')]
  const scrollToSlide = (i) => {
    slide = (i + gallery.length) % gallery.length
    const item = track.children[slide]
    track.scrollTo({
      left: item.offsetLeft - (track.clientWidth - item.clientWidth) / 2,
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    })
  }
  dots.forEach((b, i) => {
    b.onclick = () => scrollToSlide(i)
    b.setAttribute('aria-pressed', i === 0)
  })
  $('lpPrev').onclick = () => scrollToSlide(slide - 1)
  $('lpNext').onclick = () => scrollToSlide(slide + 1)
  track.onscroll = () => {
    const x = track.scrollLeft + track.clientWidth / 2
    slide = [...track.children].findIndex(
      (e) => Math.abs(e.offsetLeft + e.clientWidth / 2 - x) < e.clientWidth / 2 + 6,
    )
    if (slide < 0) slide = 0
    dots.forEach((b, i) => b.setAttribute('aria-pressed', i === slide))
  }
  return {
    ready() {
      initialized = true
      route(location.hash.slice(1), false)
    },
  }
}
