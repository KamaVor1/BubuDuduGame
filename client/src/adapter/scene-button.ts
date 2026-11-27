export function bindSceneButton(button: HTMLButtonElement, activate: () => void,
  touchScope: 'screen' | 'button' = 'screen', signal?: AbortSignal) {
  button.addEventListener('click', activate, { signal })
  // Chrome can suppress the compatibility click immediately after a board swipe.
  let start: Touch | undefined
  let secondaryTap = false
  const contacts = (event: TouchEvent) => touchScope === 'button' ? event.targetTouches : event.touches
  button.addEventListener('touchstart', event => {
    start = !button.disabled && contacts(event).length === 1 ? event.targetTouches[0] : undefined
    // A second contact can finish with a non-cancelable touchend.
    secondaryTap = !!start && touchScope === 'button' && event.touches.length > 1
    if (secondaryTap && event.cancelable) event.preventDefault()
  }, { signal, passive: touchScope === 'screen' })
  button.addEventListener('touchmove', event => {
    const touch = event.changedTouches[0]
    if (start && Math.hypot(touch.clientX - start.clientX, touch.clientY - start.clientY) > 10) start = undefined
  }, { signal, passive: true })
  button.addEventListener('touchcancel', () => { start = undefined }, { signal })
  button.addEventListener('touchend', event => {
    const touch = Array.from(event.changedTouches).find(t => t.identifier === start?.identifier)
    start = undefined
    if (event.cancelable) event.preventDefault()
    else if (!secondaryTap) return
    if (touch && contacts(event).length === 0 && !button.disabled && button.contains(document.elementFromPoint(touch.clientX, touch.clientY))) {
      button.click()
    }
  }, { signal, passive: false })
}
