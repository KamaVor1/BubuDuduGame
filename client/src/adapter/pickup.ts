import { finishMotion } from './motion.ts'

type Item = 'note' | 'cookie'

/** Keep the board position across the save and the change to the reward screen. */
export function pickupFrom(source: HTMLElement, items: Item[], x = .5, y = .5) {
  if (!source.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const origin = source.getBoundingClientRect()
  return (destination: HTMLElement) => {
    const target = destination.getBoundingClientRect()
    if (!target.width || !origin.width) return
    const endX = target.left + target.width / 2, endY = target.top + target.height / 2
    const dx = origin.left + origin.width * x - endX, dy = origin.top + origin.height * y - endY
    return Promise.all(items.map((item, i) => {
      const icon = document.createElement('i')
      icon.setAttribute('aria-hidden', 'true')
      icon.className = 'pickup ' + (item === 'cookie' ? 'biscuit' : 'paper-scrap')
      icon.style.left = endX + 'px'
      icon.style.top = endY + 'px'
      document.body.append(icon)
      const flight = icon.animate([
        { transform: `translate(${dx}px,${dy}px) rotate(-12deg)`, opacity: 1 },
        { transform: `translate(${dx * .65}px,${dy * .7 - 42}px) rotate(12deg)`, opacity: 1, offset: .45 },
        { transform: 'translate(0,0) scale(.3)', opacity: 0 },
      ], { duration: 760, delay: i * 170, easing: 'ease-in-out', fill: 'both' })
      return finishMotion(flight, 760 + i * 170).finally(() => icon.remove())
    }))
  }
}
