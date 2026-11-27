/** Decoration must release the screen even when a background tab stops painting frames. */
export async function finishMotion(animation: Animation, duration: number) {
  const finish = () => animation.finish()
  const onVisibility = () => { if (document.hidden) finish() }
  document.addEventListener('visibilitychange', onVisibility)
  const timeout = setTimeout(finish, duration + 120)
  try {
    onVisibility()
    await animation.finished
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error
  } finally {
    clearTimeout(timeout)
    document.removeEventListener('visibilitychange', onVisibility)
  }
}
