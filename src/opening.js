const $ = (id) => document.getElementById(id)
const clamp = (v) => Math.max(0, Math.min(1, v))
const curve = (v) => v * v * (3 - 2 * v)

// The iris is centred on the front element of the optical assembly, including
// the mobile crop. Scrolling never intercepts the wheel or changes scrollTop.
export function mountOpening() {
  const root = $('lpHero'),
    still = $('lpGlass'),
    stage = $('opening'),
    gate = $('irisGate'),
    plate = $('heroLens')
  const nav = document.querySelector('.lpNav'),
    intro = root.querySelector('.lensIntro')
  const media = matchMedia('(prefers-reduced-motion: reduce)')
  const fine = matchMedia('(hover: hover) and (pointer:fine)')
  let width,
    height,
    top,
    x,
    y,
    raf = 0,
    last = -1
  function measure() {
    width = stage.clientWidth
    height = stage.clientHeight
    if (!width || !height) return
    top = nav.offsetHeight
    // Offsets are measured before transforms so the transition can't chase its own centre.
    x = still.offsetParent.offsetLeft + still.offsetLeft + still.clientWidth * 0.472
    // The image has translateY(-50%) to support both aspect ratios.
    y = still.offsetParent.offsetTop + still.offsetTop + still.clientHeight * 0.04
    stage.style.setProperty('--cx', x + 'px')
    stage.style.setProperty('--cy', y + 'px')
    last = -1
    update()
  }
  function update() {
    raf = 0
    if (!height || !width || !stage.offsetWidth) return
    const progress = clamp((top - root.getBoundingClientRect().top) / height)
    nav.classList.toggle('hasScroll', scrollY > 14)
    if (progress === last) return
    last = progress
    intro.inert = !media.matches && progress >= 0.29
    if (media.matches) {
      gate.style.removeProperty('clip-path')
      plate.style.removeProperty('transform')
      stage.style.setProperty('--lift', '0px')
      return
    }
    const opening = curve(clamp((progress - 0.025) / 0.91))
    // Let the mobile lens rise into the space vacated by the headline.
    const lift = Math.max(0, y - height * 0.57) * curve(clamp(progress / 0.46))
    const cy = y - lift
    stage.style.setProperty('--lift', lift + 'px')
    const far = Math.hypot(Math.max(width - x, x), Math.max(height - cy, cy))
    const r = opening * far * 1.06
    const squeeze = 0.7 + 0.3 * opening
    // Register the horizon at the centre of the optic while the gate is small.
    // Release the offset before the mask can extend beyond the image.
    const drift = 1 - curve(clamp((opening - 0.16) / 0.31))
    const scale = Math.max(
      1 - 0.17 * drift,
      (2 * (Math.abs(x - width * 0.5) * drift + r * squeeze)) / width,
      (2 * (Math.abs(cy - height * 0.55) * drift + r)) / height,
    )
    plate.style.transform = drift
      ? 'translate3d(' +
        (x - width * 0.5) * drift +
        'px,' +
        (cy - height * 0.55) * drift +
        'px,0) scale(' +
        Math.min(1, scale) +
        ')'
      : 'none'
    stage.style.setProperty('--ringX', r * squeeze + 'px')
    stage.style.setProperty('--ringY', r + 'px')
    stage.style.setProperty('--shine', opening >= 0.5 ? 0 : Math.sin(Math.PI * opening * 2))
    gate.style.clipPath =
      opening === 1 ? 'none' : 'ellipse(' + r * squeeze + 'px ' + r + 'px at ' + x + 'px ' + cy + 'px)'
    root.style.setProperty('--open', opening)
    root.style.setProperty('--fade', 1 - curve(clamp(progress / 0.29)))
    root.style.setProperty('--read', curve(clamp((progress - 0.64) / 0.35)))
  }
  const queue = () => {
    if (!raf) raf = requestAnimationFrame(update)
  }
  const resize = new ResizeObserver(measure)
  resize.observe(stage)
  resize.observe(still)
  media.addEventListener('change', measure)
  addEventListener('scroll', queue, { passive: true })
  // A restrained specular highlight follows the viewer across the glass.
  root.addEventListener('pointermove', (e) => {
    if (!fine.matches || media.matches || last > 0.45 || !width) return
    stage.style.setProperty('--lightX', (e.clientX / width - 0.5) * 50 + '%')
    stage.style.setProperty('--lightY', ((e.clientY - top) / height - 0.5) * 40 + '%')
  })
  const sections = [...document.querySelectorAll('.lpNavMain [data-go]')]
    .map((b) => [b, $(b.dataset.go)])
    .filter(([, s]) => s)
  const focus = new IntersectionObserver(
    (changes) => {
      for (const entry of changes) {
        const button = sections.find(([, s]) => s === entry.target)[0]
        if (entry.isIntersecting) button.setAttribute('aria-current', 'location')
        else button.removeAttribute('aria-current')
      }
    },
    { rootMargin: '-25% 0px -60% 0px' },
  )
  for (const [, s] of sections) focus.observe(s)
  measure()
  return measure
}
export function mountShowcase(items, image) {
  const controls = [...document.querySelectorAll('.benchToggle')]
  const picture = $('benchPicture'),
    img = picture.querySelector('img')
  for (const [index, b] of controls.entries()) {
    b.onclick = () => {
      if (b.getAttribute('aria-expanded') === 'true') return
      controls.forEach((c, i) => {
        const chosen = i === index
        c.setAttribute('aria-expanded', chosen)
        $('bench' + i).hidden = !chosen
      })
      const [id, title, , , key] = items[index]
      picture.hidden = index === 0
      $('lpWipe').hidden = index !== 0
      if (index) {
        picture.dataset.go = id
        picture.setAttribute('aria-label', '打开' + title)
        img.alt = title + '预览'
        img.src = image(key)
      }
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.querySelector('.benchMedia').animate(
          [
            { opacity: 0.25, transform: 'translateY(6px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 390, easing: 'ease-out' },
        )
      }
    }
    b.onkeydown = (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        const n = (index + (e.key === 'ArrowUp' ? -1 : 1) + controls.length) % controls.length
        controls[n].focus()
        controls[n].click()
      }
    }
  }
}
