import { side, type Cell } from '../domain/board.ts'

// Distances are measured in cells, independent of canvas size and display density.
type GestureMode = 'slide' | 'swap'
export function swipeNeighbor(from: Cell, to: Cell, dx: number, dy: number, size = side, mode: GestureMode = 'swap'): Cell | undefined {
  if (mode === 'swap' && Math.abs(from.row - to.row) + Math.abs(from.col - to.col) === 1) {
    return to
  }
  const major = Math.max(Math.abs(dx), Math.abs(dy))
  const minor = Math.min(Math.abs(dx), Math.abs(dy))
  if (major < 0.25 || major < 1.5 * minor) return
  const neighbor = Math.abs(dx) > Math.abs(dy)
    ? { row: from.row, col: from.col + Math.sign(dx) }
    : { row: from.row + Math.sign(dy), col: from.col }
  if (neighbor.row >= 0 && neighbor.row < size && neighbor.col >= 0 && neighbor.col < size) return neighbor
}

export function bindGesture(canvas: HTMLCanvasElement, size: number, mode: GestureMode, ready: () => boolean, move: (from: Cell, to: Cell) => void,
  tap?: (cell: Cell, distanceFromCenter: number) => void, selectingRow?: () => boolean) {
  const listeners = new AbortController()
  const options = { signal: listeners.signal }
  let active: { id: number; from: Cell; x: number; y: number; leftStart: boolean; dragged: boolean; startTime: number } | undefined

  function locate(event: PointerEvent): Cell | undefined {
    const bounds = canvas.getBoundingClientRect()
    const col = Math.floor((event.clientX - bounds.left) * size / bounds.width)
    const row = Math.floor((event.clientY - bounds.top) * size / bounds.height)
    if (col >= 0 && row >= 0 && col < size && row < size) return { row, col }
  }

  function reset() {
    const id = active?.id
    active = undefined
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
  }

  function finish(event: PointerEvent) {
    if (!active || active.id !== event.pointerId) return
    const { from, x, y, leftStart, dragged, startTime } = active
    const to = locate(event)
    reset()
    if (!to || event.button !== 0) return
    const bounds = canvas.getBoundingClientRect()
    const dx = (event.clientX - x) * size / bounds.width
    const dy = (event.clientY - y) * size / bounds.height
    const sameCell = from.row === to.row && from.col === to.col
    const tapCell = () => tap?.(from, Math.hypot(
      (event.clientX - bounds.left) * size / bounds.width - from.col - 0.5,
      (event.clientY - bounds.top) * size / bounds.height - from.row - 0.5))
    if (selectingRow?.()) {
      if (sameCell && !leftStart) tapCell()
      return
    }
    if (sameCell && leftStart) return
    const neighbor = swipeNeighbor(from, to, dx, dy, size, mode)
    if (neighbor) move(from, neighbor)
    else if (mode === 'slide' && sameCell && !dragged && Math.hypot(dx, dy) < 0.15 && event.timeStamp - startTime <= 500) tapCell()
  }

  if (mode === 'slide') {
    window.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' && !event.isPrimary) reset()
    }, { ...options, capture: true })
  }
  canvas.addEventListener('pointerdown', event => {
    if (!ready() || active || !event.isPrimary || event.button !== 0) return
    const from = locate(event)
    if (!from) return
    // A compatibility mousedown after a touch tap can steal focus from the opened scene.
    if (mode === 'slide') event.preventDefault()
    active = { id: event.pointerId, from, x: event.clientX, y: event.clientY, leftStart: false, dragged: false, startTime: event.timeStamp }
    if (event.pointerType !== 'mouse') canvas.setPointerCapture(event.pointerId)
  }, options)
  canvas.addEventListener('pointermove', event => {
    if (!active || event.pointerId !== active.id) return
    const cell = locate(event)
    if (!cell || (event.pointerType === 'mouse' && (event.buttons & 1) === 0)) reset()
    else if (cell.row !== active.from.row || cell.col !== active.from.col) active.leftStart = true
    else if (mode === 'slide') {
      const bounds = canvas.getBoundingClientRect()
      if (Math.hypot((event.clientX - active.x) / bounds.width, (event.clientY - active.y) / bounds.height) * size >= 0.15) active.dragged = true
    }
  }, options)
  canvas.addEventListener('pointerup', finish, options)
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options)
  for (const type of ['pointercancel', 'pointerleave', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, event => { if (active?.id === event.pointerId) reset() }, options)
  }
  window.addEventListener('blur', reset, options)
  document.addEventListener('visibilitychange', () => { if (document.hidden) reset() }, options)
  return { cancel: reset, close() { reset(); listeners.abort() } }
}
