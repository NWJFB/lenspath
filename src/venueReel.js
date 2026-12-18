// Native scroll-snap keeps touch, trackpad and browser focus behavior intact.
export function mountVenueReel(section) {
  const track = section.querySelector('.sceneReel')
  const toggle = section.querySelector('#lpSceneToggle')
  const dots = [...section.querySelectorAll('[data-dot]')]
  const cards = [...track.children]
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const delay = 4000
  let enabled = !motion.matches
  let visible = false
  let dragging = false
  let hoveringAction = false
  let timer, settle, active = 0
  const wrap = (n) => (n + cards.length) % cards.length

  // A visual repeat at either edge lets the last and first shots sit side by side.
  // Only real slides can receive keyboard focus and open a project.
  function repeat(frame) {
    const copy = frame.cloneNode(true)
    copy.removeAttribute('data-place')
    copy.setAttribute('aria-hidden', 'true')
    copy.inert = true
    copy.querySelector('button').removeAttribute('data-scene')
    return copy
  }
  const lineup = [repeat(cards.at(-1)), ...cards, repeat(cards[0])]
  track.prepend(lineup[0])
  track.append(lineup.at(-1))
  const center = (el) => el.offsetLeft - (track.clientWidth - el.clientWidth) / 2
  const snap = (el) => track.scrollTo({ left: center(el), behavior: 'instant' })
  const selected = () => {
    const stride = cards[1].offsetLeft - cards[0].offsetLeft
    return stride ? Math.round((track.scrollLeft - center(cards[0])) / stride) : active
  }
  function indicate(i) {
    active = wrap(i)
    dots.forEach((dot, n) => dot.setAttribute('aria-pressed', String(n === active)))
  }
  function move(i) {
    clearTimeout(timer)
    const target = lineup[i + 1] || cards[wrap(i)]
    track.scrollTo({ left: center(target), behavior: motion.matches ? 'instant' : 'smooth' })
    if (Math.abs(track.scrollLeft - center(target)) < 1) settled()
  }
  function allowed() {
    return enabled && visible && !document.hidden && !dragging && !hoveringAction &&
      !document.querySelector('dialog[open]') && !track.closest('[hidden]') &&
      !track.querySelector('button:focus-visible')
  }
  function schedule() {
    clearTimeout(timer)
    section.classList.remove('autoRunning')
    if (!allowed()) return
    section.classList.add('autoRunning')
    timer = setTimeout(() => {
      if (allowed()) move(active + 1)
    }, delay)
  }
  function settled() {
    clearTimeout(settle)
    if (dragging || !track.clientWidth) return
    const i = selected()
    indicate(i)
    if (i < 0 || i >= cards.length) snap(cards[active])
    schedule()
  }
  function paintSwitch() {
    const label = enabled ? '暂停片场轮播' : '播放片场轮播'
    toggle.setAttribute('aria-label', label)
    toggle.title = label
    toggle.innerHTML = ICONS[enabled ? 'player-pause' : 'player-play']
    schedule()
  }
  toggle.onclick = () => { enabled = !enabled; paintSwitch() }
  motion.addEventListener('change', () => { enabled = !motion.matches; paintSwitch() })
  section.querySelector('#lpPrev').onclick = () => move(active - 1)
  section.querySelector('#lpNext').onclick = () => move(active + 1)
  dots.forEach((dot, i) => { dot.onclick = () => move(i) })
  track.addEventListener('scroll', () => {
    clearTimeout(timer)
    clearTimeout(settle)
    section.classList.remove('autoRunning')
    if (track.clientWidth) indicate(selected())
    settle = setTimeout(settled, 160)
  }, { passive: true })
  track.addEventListener('scrollend', settled)
  track.addEventListener('pointerdown', () => { dragging = true; schedule() })
  const release = () => {
    if (!dragging) return
    dragging = false
    clearTimeout(settle)
    settle = setTimeout(settled, 180)
  }
  window.addEventListener('pointerup', release)
  window.addEventListener('pointercancel', release)
  track.addEventListener('focusin', schedule)
  track.addEventListener('focusout', () => queueMicrotask(schedule))
  for (const item of cards) {
    const button = item.querySelector('button')
    button.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'mouse') { hoveringAction = true; schedule() }
    })
    button.addEventListener('pointerleave', () => { hoveringAction = false; schedule() })
  }
  document.addEventListener('visibilitychange', schedule)
  document.addEventListener('toggle', (e) => {
    if (e.target.tagName === 'DIALOG') schedule()
  }, true)
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && entry.intersectionRatio >= 0.35
    if (!visible) dragging = hoveringAction = false
    schedule()
  }, { threshold: [0, 0.35] }).observe(track)
  new ResizeObserver(() => {
    if (track.clientWidth && !dragging) snap(cards[active])
  }).observe(track)
  section.style.setProperty('--venue-delay', delay + 'ms')
  indicate(0)
  snap(cards[0])
  paintSwitch()
}
