import type { JourneyProgress, JourneySession } from './journey.ts'
import type { mountTownMap } from './town-map.ts'

const entryCost = 1

export function findLabel(saved: string) {
  if (saved === 'Записка Дуду') return 'Записка со звездой'
  if (saved === 'Коробка с частями снимка') return 'Координаты из ящиков кондитера'
  if (saved === 'Билет в музыкальный киоск') return 'Обрывок с фотографии'
  return saved
}

type Card = { item: string; label: string; render(): HTMLElement; onOpen?(): void }
type Scene = { show(progress: JourneyProgress): void; saving(error: boolean): void; close?(): void }

interface HouseEntry {
  id: string
  mainPointOpen(progress: JourneyProgress): boolean
  mainPointHint: string
  cookieHint: string
  openLabel: string
}

export function hasOpenedHouse(progress: JourneyProgress, id: string) {
  return progress.openedHouses?.includes(id) ?? false
}

export function houseEntry(house: HouseEntry, progress: JourneyProgress) {
  const open = hasOpenedHouse(progress, house.id)
  let blocked: string | undefined
  if (!house.mainPointOpen(progress)) blocked = house.mainPointHint
  else if (!open && progress.cookies < entryCost) blocked = house.cookieHint
  return { open, blocked, canBuy: !open && !blocked, price: open ? house.openLabel : `Домик · ${entryCost} 🍪` }
}

export interface House extends HouseEntry {
  anchor: string
  title: string
  template: string
  souvenir(progress: JourneyProgress): Card | undefined
  mount(section: HTMLElement, journey: JourneySession, leave: () => void): Scene
}

export function mountHouses(definitions: House[], journey: JourneySession, town: ReturnType<typeof mountTownMap>) {
  const el = (id: string) => document.getElementById(id)!
  const field = el('field'), bag = el('backpack'), bagButton = el('open-backpack')
  let active: Scene | undefined
  let progress: JourneyProgress
  let returnCell = 'kitchen-cell', currentCell = returnCell

  function focusCell(id: string) {
    const cell = el(id)
    cell.tabIndex = -1
    cell.focus()
  }
  field.addEventListener('focusin', event => {
    const cell = (event.target as HTMLElement).closest('li')
    if (cell && !cell.dataset.anchor) returnCell = cell.id
  })

  const markers = definitions.map(definition => {
    const anchor = el(definition.anchor + '-cell')
    const marker = document.createElement('li')
    marker.id = definition.id + '-cell'
    marker.dataset.anchor = anchor.id
    town.positionMarker(marker, definition.id)
    marker.hidden = true
    const title = document.createElement('strong')
    title.textContent = definition.title
    const price = document.createElement('span')
    const enter = document.createElement('button')
    enter.id = 'enter-' + definition.id
    const reason = document.createElement('span')
    reason.id = definition.id + '-reason'
    reason.setAttribute('role', 'status')
    reason.hidden = true
    marker.append(title, price, reason, enter)
    anchor.after(marker)

    const template = document.createElement('template')
    template.innerHTML = definition.template.replaceAll('{{entryCost}}', String(entryCost))
    const section = template.content.firstElementChild as HTMLElement
    section.classList.add('souvenir-house')
    field.after(section)
    const scene = definition.mount(section, journey, () => {
      active?.close?.()
      active = undefined
      section.hidden = true
      field.hidden = false
      town.returnTo(anchor.id)
      focusCell(anchor.id)
    })
    enter.addEventListener('click', () => {
      const { blocked } = houseEntry(definition, progress)
      if (blocked) {
        reason.textContent = blocked
        reason.hidden = false
        enter.setAttribute('aria-describedby', reason.id)
        return
      }
      void town.enter(enter.id, () => {
        active = scene
        field.hidden = true
        section.hidden = false
        scene.show(progress)
      }, hasOpenedHouse(progress, definition.id))
    })
    return (next: JourneyProgress, previous?: JourneyProgress) => {
      marker.hidden = false
      reason.hidden = true
      enter.removeAttribute('aria-describedby')
      price.textContent = houseEntry(definition, next).price
      marker.classList.toggle('unavailable', !!houseEntry(definition, next).blocked)
      enter.textContent = definition.title + ' · ' + price.textContent
      if (active === scene && previous && !hasOpenedHouse(previous, definition.id) && hasOpenedHouse(next, definition.id)) {
        const payment = document.createElement('span')
        payment.className = 'payment-slot'
        payment.setAttribute('aria-label', 'Вход оплачен одной печенькой')
        const coin = document.createElement('i')
        coin.className = 'biscuit entry-payment'
        payment.append(coin)
        section.append(payment)
        setTimeout(() => payment.remove(), 1000)
      }
    }
  })

  bagButton.addEventListener('click', () => {
    const cards = definitions.flatMap(def => def.souvenir(progress) ?? [])
    const souvenirs = new Set(cards.map(card => card.item))
    el('backpack-finds').textContent = progress.backpack.filter(item => !souvenirs.has(item)).map(findLabel).join(', ') || 'Пока пусто'
    el('backpack-empty').hidden = cards.length > 0
    const contents = el('backpack-cards')
    contents.replaceChildren()
    for (const card of cards) {
      const open = document.createElement('button')
      open.textContent = card.label
      const body = card.render()
      body.hidden = true
      open.addEventListener('click', () => {
        body.hidden = !body.hidden
        if (body.hidden) pauseMedia(body)
        else card.onOpen?.()
        open.setAttribute('aria-expanded', String(!body.hidden))
      })
      open.setAttribute('aria-expanded', 'false')
      contents.append(open, body)
    }
    field.hidden = true
    bag.hidden = false
    el('backpack-title').focus()
  })
  el('leave-backpack').addEventListener('click', () => {
    pauseMedia(bag)
    bag.hidden = true
    field.hidden = false
    focusCell(returnCell)
  })
  return {
    active: () => !!active,
    saving: (error: boolean) => active?.saving(error),
    update(next: JourneyProgress, cell: string) {
      const previous = progress
      progress = next
      bagButton.hidden = false
      if (currentCell !== cell + '-cell') returnCell = cell + '-cell'
      currentCell = cell + '-cell'
      markers.forEach(update => update(next, previous))
      if (active) {
        field.hidden = true
        active.show(next)
      }
    },
  }
}

function pauseMedia(container: HTMLElement) {
  container.querySelectorAll<HTMLMediaElement>('video, audio').forEach(player => player.pause())
}
