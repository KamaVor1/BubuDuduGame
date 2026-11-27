import { layOutNote } from './note-desk.ts'
import { Workshop, tracePath } from '../domain/workshop.ts'
import { bindSceneButton } from './scene-button.ts'

export function mountWorkshop(scene: HTMLElement, open: () => void, atDesk: boolean, latitude: string, longitude: string) {
  const puzzle = new Workshop()
  const controller = new AbortController()
  const grid = scene.querySelector<HTMLElement>('#workshop-grid')!
  const envelope = scene.querySelector<HTMLButtonElement>('#open-envelope')!
  const hint = scene.querySelector<HTMLButtonElement>('#workshop-hint')!
  const status = scene.querySelector<HTMLElement>('#workshop-message')!
  const directions = ['вверх', 'вправо', 'вниз', 'влево']
  const lock = scene.querySelector<HTMLElement>('#workshop-lock')!
  const desk = scene.querySelector<HTMLElement>('#note-desk')!
  const enterDesk = () => {
    status.textContent = ''
    lock.hidden = true
    desk.hidden = false
    layOutNote(desk, controller.signal, open, latitude, longitude)
  }
  let buttons: HTMLButtonElement[] = []
  function layOut() {
    grid.style.setProperty('--lock-side', String(puzzle.lock.side))
    buttons = puzzle.tiles.map((_, cell) => {
      const button = document.createElement('button')
      bindSceneButton(button, () => { puzzle.rotate(cell); render() }, 'screen', controller.signal)
      return button
    })
    grid.replaceChildren(...buttons)
  }
  function render() {
    const { path, complete } = tracePath(puzzle.tiles)
    buttons.forEach((button, cell) => {
      const ports = puzzle.tiles[cell]
      button.replaceChildren(...ports.map(port => {
        const line = document.createElement('i')
        line.className = 'port port-' + port
        return line
      }))
      const connected = path.includes(cell)
      button.classList.toggle('connected', connected)
      button.classList.toggle('break', puzzle.hintCell === cell)
      button.setAttribute('aria-label', 'Плитка ' + (cell + 1) + ', ' + ports.map(p => directions[p]).join(' и ') +
        (connected ? ', соединена с ручкой' : '') + (puzzle.hintCell === cell ? ', первый разрыв' : ''))
    })
    scene.querySelector<HTMLElement>('#lock-stage')!.textContent = 'Защёлка ' + (puzzle.stage + 1) + ' из 3 · ' + puzzle.lock.name
    envelope.textContent = puzzle.last ? 'Открыть дверь' : 'Закрепить и перейти дальше'
    envelope.disabled = !complete
    hint.disabled = complete
    status.textContent = complete ? (puzzle.last ? 'Последний засов открыт!' : 'Получилось! Закрепи эту часть механизма.') :
      puzzle.hintCell === null ? '' : 'Первый разрыв у плитки ' + (puzzle.hintCell + 1) + '.'
  }
  bindSceneButton(hint, () => { puzzle.hint(); render() }, 'screen', controller.signal)
  bindSceneButton(envelope, () => {
    if (puzzle.advance()) {
      layOut()
      render()
      buttons[0].focus()
    } else if (tracePath(puzzle.tiles).complete) enterDesk()
  }, 'screen', controller.signal)
  lock.hidden = atDesk
  desk.hidden = !atDesk
  if (atDesk) enterDesk()
  else {
    layOut()
    render()
  }
  return { close() { controller.abort(); desk.hidden = true; buttons.forEach(button => { button.disabled = true }); envelope.disabled = true; hint.disabled = true } }
}
