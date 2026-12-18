// Keep the same part of the cover or feature in view across a quarter-turn.
// Track the position before resize, not the hash (the user may have scrolled on).
export function adaptScreen(home) {
  const nav = home.querySelector('.lpNav')
  const sections = [...home.querySelectorAll(':scope > section, :scope > footer')]
  let width = innerWidth
  let portrait = innerHeight > width
  let anchor, frame

  function remember() {
    frame = 0
    if (home.hidden || width !== innerWidth) return
    const line = nav.offsetHeight + 1
    for (const section of sections) {
      const { top, bottom, height } = section.getBoundingClientRect()
      if (top <= line && bottom > line) {
        anchor = { section, progress: (line - top) / height }
        break
      }
    }
  }
  addEventListener(
    'scroll',
    () => {
      if (!frame) frame = requestAnimationFrame(remember)
    },
    { passive: true },
  )
  addEventListener('resize', () => {
    if (width === innerWidth) return
    const turning =
      portrait !== innerHeight > innerWidth &&
      Math.min(width, innerWidth) <= 1024 &&
      Math.abs(innerWidth - width) > 80
    width = innerWidth
    portrait = innerHeight > width
    if (turning && anchor && !home.hidden && !document.querySelector('dialog[open]')) {
      const rect = anchor.section.getBoundingClientRect()
      scrollBy({ top: rect.top + rect.height * anchor.progress - nav.offsetHeight - 1, behavior: 'instant' })
    }
    remember()
  })
  remember()

  // Some touch browsers shrink only the visual viewport for the keyboard.
  // Leave pinch zoom, URL-bar changes and desktop window resizing alone.
  const viewport = window.visualViewport
  if (!viewport) return
  const root = document.documentElement
  function fitKeyboard() {
    const keyboard =
      viewport.scale === 1 &&
      innerHeight - viewport.height > 100 &&
      document.activeElement?.matches('input,textarea,[contenteditable="true"]')
    root.toggleAttribute('data-soft-keys', Boolean(keyboard))
    if (keyboard) {
      root.style.setProperty('--lpViewport', viewport.height + 'px')
      root.style.setProperty('--lpOffset', viewport.offsetTop + 'px')
    } else {
      root.style.removeProperty('--lpViewport')
      root.style.removeProperty('--lpOffset')
    }
  }
  viewport.addEventListener('resize', fitKeyboard)
  viewport.addEventListener('scroll', fitKeyboard)
  document.addEventListener('focusin', fitKeyboard)
  document.addEventListener('focusout', () => requestAnimationFrame(fitKeyboard))
}
