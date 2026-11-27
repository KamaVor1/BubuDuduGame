import { asset } from 'virtual:gift-kit-assets'
import { hasOpenedHouse, houseEntry, type House } from '../../adapter/houses.ts'
import type { JourneyProgress } from '../../adapter/journey.ts'
import { bindSceneButton } from '../../adapter/scene-button.ts'
import template from './scene.html?raw'
import './style.css'

const capsuleIds = ['heart', 'hug', 'ride'] as const
type CapsuleId = typeof capsuleIds[number]
declare const __GIFT_KIT__: { capsules: Record<CapsuleId, { image: string; caption: string }> }
const cards = __GIFT_KIT__.capsules
const photo = (p: JourneyProgress) => capsuleIds.find(id => id === p.souvenirs?.capsules)

function picture(id: CapsuleId) {
  const image = new Image()
  image.src = asset(cards[id].image)
  image.alt = cards[id].caption
  return image
}
function print(id: CapsuleId) {
  const figure = document.createElement('figure')
  figure.className = 'capsule-print'
  const caption = document.createElement('figcaption')
  caption.textContent = cards[id].caption
  figure.append(picture(id), caption)
  return figure
}

export const house: House = {
  id: 'capsules',
  title: 'Фотокапсулы',
  anchor: 'photo',
  template,
  mainPointOpen: p => !!p.cafeOrder,
  mainPointHint: 'Сначала открой фотобудку.',
  cookieHint: 'Чтобы открыть автомат, нужна одна печенька.',
  openLabel: 'Открыт',
  souvenir(progress) {
    const choice = photo(progress)
    if (choice) return { item: 'Фотокапсула', label: 'Открыть фотокапсулу', render: () => print(choice) }
  },
  mount(section, journey, leave) {
    const el = (id: string) => section.querySelector<HTMLElement>('#' + id)!
    const slots = el('capsule-slots'), game = el('capsule-game'), claw = el('capsule-claw')
    const machineCase = claw.parentElement!
    const status = el('capsule-message'), purchase = el('buy-capsules'), retry = el('capsule-retry')
    const exit = el('leave-capsules'), drop = el('drop-capsule') as HTMLButtonElement
    const cable = el('claw-length') as HTMLInputElement
    function adjustCable() {
      claw.style.height = (28 + cable.valueAsNumber * 18) + 'px'
      status.textContent = 'Глубина капсулы: ' + (selected + 1) + '. Длина троса: ' + cable.value + '.'
    }
    cable.oninput = adjustCable
    let selected = 1, dropping = false, failed = false
    let pending: (() => void) | undefined

    function select(index: number) {
      if (dropping) return
      selected = index
      adjustCable()
      claw.style.left = (index + .5) * 100 / capsuleIds.length + '%'
      Array.from(slots.children).forEach((slot, i) => slot.setAttribute('aria-pressed', String(i === index)))
    }
    for (const [i, id] of capsuleIds.entries()) {
      const button = document.createElement('button')
      button.setAttribute('aria-label', 'Навести клешню: ' + cards[id].caption)
      const image = picture(id)
      image.draggable = false
      button.append(image)
      button.addEventListener('click', () => select(i))
      slots.append(button)
    }
    select(1)
    function aim(e: PointerEvent) {
      const rect = machineCase.getBoundingClientRect()
      select(Math.max(0, Math.min(2, Math.floor(3 * (e.clientX - rect.left) / rect.width))))
    }
    machineCase.addEventListener('pointerdown', e => {
      if (!e.isPrimary || e.button !== 0) return
      machineCase.setPointerCapture(e.pointerId)
      aim(e)
    })
    machineCase.addEventListener('pointermove', e => {
      if (machineCase.hasPointerCapture(e.pointerId)) aim(e)
    })
    purchase.addEventListener('click', () => {
      pending = journey.houseAction('openHouse', { houseId: house.id }, p => hasOpenedHouse(p, house.id))
      pending()
    })
    bindSceneButton(drop, async () => {
      if (game.hidden || dropping) return
      if (cable.valueAsNumber !== selected + 1) {
        status.textContent = 'Клешня прошла мимо! Установи длину троса на ' + (selected + 1) + ' и попробуй снова.'
        return
      }
      dropping = true
      cable.disabled = true
      exit.hidden = true
      const photoId = capsuleIds[selected]
      const chosen = slots.children[selected].getBoundingClientRect()
      const distance = chosen.top + chosen.height / 2 - claw.getBoundingClientRect().bottom
      const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 460
      claw.animate([{ translate: '0 0' }, { translate: '0 ' + distance + 'px' }, { translate: '0 0' }], { duration })
      await new Promise(resolve => setTimeout(resolve, duration))
      pending = journey.houseAction('claimSouvenir', { houseId: 'capsules', choiceId: photoId }, p => !!photo(p))
      pending()
    })
    retry.addEventListener('click', () => pending?.())
    exit.addEventListener('click', leave)

    function saving(error: boolean) {
      failed = error
      game.hidden = !dropping || error
      drop.disabled = true
      purchase.hidden = true
      status.textContent = error ? 'Не удалось получить ответ от автомата.' : dropping ? 'Достаём капсулу…' : 'Открываем автомат…'
      exit.hidden = !error
      retry.hidden = !error
      if (error) retry.focus()
    }
    return {
      saving,
      show(progress) {
        const choice = photo(progress)
        const { open, blocked, canBuy } = houseEntry(house, progress)
        if (failed && !(dropping ? choice : open)) {
          saving(true)
          return
        }
        pending = undefined
        dropping = failed = false
        drop.disabled = false
        cable.disabled = false
        exit.hidden = false
        retry.hidden = true
        game.hidden = !open || !!choice
        purchase.hidden = !canBuy
        const result = el('capsule-result')
        result.replaceChildren()
        result.hidden = !choice
        if (choice) result.append(print(choice))
        status.textContent = choice ? 'Этот снимок лежит в твоём рюкзаке.' :
          open ? 'Наведи клешню на снимок, выставь трос по глубине капсулы и опусти клешню.' :
          blocked ?? 'Внутри три капсулы. Выбери одну фотографию на память.'
        el('capsule-title').focus()
      },
    }
  },
}
