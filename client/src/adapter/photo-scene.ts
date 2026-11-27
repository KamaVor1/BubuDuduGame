import { bindSceneButton } from './scene-button.ts'
import { photoColumns, photoRows, PhotoInspection, PhotoPuzzle, type PhotoSet } from '../domain/photo.ts'

export function mountPhoto(scene: HTMLElement, photo: PhotoSet, onFlip: () => void) {
  const puzzle = new PhotoPuzzle()
  const grid = scene.querySelector<HTMLElement>('#photo-grid')!
  const reference = scene.querySelector<HTMLDetailsElement>('#photo-reference')!
  reference.open = reference.hidden = false
  const thumbnail = scene.querySelector<HTMLImageElement>('#photo-reference img')!
  thumbnail.src = photo.image
  const guide = scene.querySelector<HTMLElement>('#photo-guide')!
  const inspect = scene.querySelector<HTMLButtonElement>('#inspect-photo')!
  const image = scene.querySelector<HTMLImageElement>('#whole-photo')!
  const area = scene.querySelector<HTMLElement>('#photo-area')!
  const lens = scene.querySelector<HTMLElement>('#photo-lens')!
  const region = scene.querySelector<HTMLElement>('#photo-region')!
  const target = scene.querySelector<HTMLButtonElement>('#photo-target')!
  const help = scene.querySelector<HTMLButtonElement>('#photo-help')!
  const front = scene.querySelector<HTMLElement>('#ticket-front')!
  const flip = scene.querySelector<HTMLButtonElement>('#flip-ticket')!
  const inspection = new PhotoInspection(photo.dudu)
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  let pointer: number | undefined
  let sample: { x: number; y: number } | undefined
  let inspecting = false
  let flipped = false

  area.hidden = help.hidden = front.hidden = region.hidden = target.hidden = lens.hidden = true
  flip.disabled = false
  const r = photo.dudu
  Object.assign(region.style, {
    left: r.x * 100 + '%', top: r.y * 100 + '%', width: r.width * 100 + '%', height: r.height * 100 + '%'
  })
  target.style.left = (r.x + r.width / 2) * 100 + '%'
  target.style.top = (r.y + r.height * 0.75) * 100 + '%'
  lens.style.backgroundImage = `url("${photo.image}")`

  function move(event: PointerEvent) {
    if (pointer !== event.pointerId) return
    const bounds = image.getBoundingClientRect()
    const x = event.clientX - bounds.left, y = event.clientY - bounds.top
    if (!bounds.width || !bounds.height || x < 0 || x > bounds.width || y < 0 || y > bounds.height) {
      stop(event)
      return
    }
    sample = { x: x / bounds.width, y: y / bounds.height }
    inspection.inspect(sample.x, sample.y)
    target.hidden = !inspection.ticketVisible
    lens.hidden = false
    positionLens(bounds)
  }
  function positionLens(bounds: DOMRectReadOnly) {
    if (!sample || !inspecting || !bounds.width || !bounds.height) return
    const x = sample.x * bounds.width, y = sample.y * bounds.height
    const radius = lens.offsetWidth / 2
    lens.style.left = Math.min(bounds.width - radius * 2, Math.max(0, x - radius)) + 'px'
    lens.style.top = (y >= radius * 2 + 12 ? y - radius * 2 - 10 : Math.min(bounds.height - radius * 2, y + 12)) + 'px'
    lens.style.backgroundSize = `${bounds.width * 2}px ${bounds.height * 2}px`
    lens.style.backgroundPosition = `${radius - x * 2}px ${radius - y * 2}px`
  }
  const resize = new ResizeObserver(() => positionLens(image.getBoundingClientRect()))
  resize.observe(image)

  function stop(event: PointerEvent) {
    if (event.pointerId !== pointer) return
    pointer = undefined
    if (area.hasPointerCapture(event.pointerId)) area.releasePointerCapture(event.pointerId)
  }
  area.addEventListener('pointerdown', event => {
    if (!inspecting || event.target === target || event.button !== 0 || pointer !== undefined) return
    pointer = event.pointerId
    area.setPointerCapture(pointer)
    move(event)
  }, options)
  area.addEventListener('pointermove', move, options)
  for (const event of ['pointerup', 'pointercancel', 'pointerleave', 'lostpointercapture'] as const) {
    area.addEventListener(event, stop, options)
  }
  bindSceneButton(help, () => {
    if (!inspecting) return
    inspection.hint()
    region.hidden = false
    if (inspection.hintLevel === 1) guide.textContent = 'Поищи в обведённой части снимка.'
    else {
      guide.textContent = 'Из-за края выглядывает бумажка с цифрами. Поднимем?'
      target.hidden = false
      help.hidden = true
      target.focus()
    }
  }, 'screen', listeners.signal)
  bindSceneButton(target, () => {
    if (!inspecting || !inspection.ticketVisible) return
    inspection.take()
    inspecting = false
    pointer = undefined
    area.hidden = help.hidden = guide.hidden = true
    front.hidden = false
    flip.focus()
  }, 'screen', listeners.signal)
  flip.addEventListener('click', () => {
    if (!inspection.found || flipped) return
    flipped = true
    flip.disabled = true
    onFlip()
  }, options)
  const buttons = puzzle.pieces.map((_, position) => {
    const tile = document.createElement('button')
    tile.type = 'button'
    tile.style.backgroundImage = `url("${photo.image}")`
    tile.addEventListener('click', () => {
      puzzle.choose(position)
      render()
      if (puzzle.solved) inspect.focus()
    }, { signal: listeners.signal })
    return tile
  })
  function render() {
    buttons.forEach((button, position) => {
      const piece = puzzle.pieces[position]
      button.style.backgroundPosition = `${piece % photoColumns * 100 / (photoColumns - 1)}% ${Math.floor(piece / photoColumns) * 100 / (photoRows - 1)}%`
      button.setAttribute('aria-label', `Место ${position + 1}, фрагмент ${piece + 1}`)
      button.setAttribute('aria-pressed', String(puzzle.selected === position))
      button.disabled = puzzle.solved
    })
    inspect.hidden = !puzzle.solved
    guide.textContent = puzzle.solved ? 'Снимок снова целый! Рассмотри его поближе. Что это торчит из-за края?' : puzzle.selected === null
      ? 'Нажми на два фрагмента, чтобы поменять их местами.'
      : 'Выбери второй фрагмент. Повторное нажатие снимает выбор.'
  }
  grid.style.setProperty('--photo-cols', String(photoColumns))
  grid.style.setProperty('--photo-rows', String(photoRows))
  grid.replaceChildren(...buttons)
  grid.hidden = false
  image.hidden = true
  guide.hidden = false
  render()
  inspect.addEventListener('click', () => {
    if (!puzzle.solved || inspect.hidden) return
    reference.hidden = true
    image.src = photo.image
    image.alt = photo.description
    grid.hidden = inspect.hidden = true
    area.hidden = image.hidden = help.hidden = false
    inspecting = true
    guide.textContent = 'Веди лупу по снимку, удерживая палец или кнопку мыши. Поищи клочок бумаги.'
    image.focus()
  }, { signal: listeners.signal })
  buttons[0].focus()
  return { close() {
    if (pointer !== undefined && area.hasPointerCapture(pointer)) area.releasePointerCapture(pointer)
    pointer = undefined
    inspecting = false
    resize.disconnect()
    listeners.abort()
    grid.replaceChildren()
    image.hidden = true
    image.removeAttribute('src')
  } }
}
