import '../adapter/style.css'
import { drawMagician } from '../adapter/magician.ts'
document.getElementById('kiosk-sighting')?.prepend(drawMagician())
import { GameShell } from '../adapter/shell.ts'
import { newActionId } from '../adapter/journey.ts'
import { houses } from './house-registry.ts'
import { mountBoard } from '../adapter/board-scene.ts'
import { CafeAttempt } from '../service/cafe.ts'

import { ParkAttempt } from '../service/park.ts'
import { mountWorkshop } from '../adapter/workshop-scene.ts'
import { mountPark } from '../adapter/park-scene.ts'
import { KitchenAttempt } from '../service/kitchen.ts'
import { mountKitchen } from '../adapter/kitchen-scene.ts'
import { mountPhoto } from '../adapter/photo-scene.ts'
import { mountClue, mountKiosk } from '../adapter/kiosk-scene.ts'
import { selectedGiftKit } from './gift-kit.ts'
import { selectPhoto } from './photo-sets.ts'
import { keepsakeEdition, selectKeepsakes } from './keepsakes.ts'

const giftKit = selectedGiftKit()
const params = new URLSearchParams(location.search)
// Give a visitor arriving at the bare address a bookmarkable, independent game.
if (!params.size) {
  let id = newActionId()
  try {
    const previous = localStorage.getItem('bubu-dudu.default-journey')
    if (previous && /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(previous)) id = previous
    else localStorage.setItem('bubu-dudu.default-journey', id)
  } catch { /* The address still carries the journey when local storage is unavailable. */ }
  params.set('journey', id)
  history.replaceState(null, '', '?' + params + location.hash)
}
const preview = params.get('art')
const edition = preview ? keepsakeEdition(preview) : giftKit.id
const art = preview ? selectKeepsakes(preview) : giftKit.keepsakes
for (const [item, url] of Object.entries(art)) {
  document.querySelectorAll<HTMLImageElement>(`img[data-keepsake="${item}"]`).forEach(image => { image.src = url })
}
document.documentElement.style.setProperty('--strawberry', `url("${art.strawberry}")`)

if (params.has('tag-sample')) {
  document.getElementById('tag-sample')!.hidden = false
} else {
  let rehearsal = params.get('cafe')
  new GameShell(
    identity => {
      const attempt = new CafeAttempt(identity, rehearsal)
      rehearsal = null
      return attempt
    },
    (parent, attempt, show) => mountBoard(parent, attempt, show, art.strawberry),
    id => new ParkAttempt(id),
    (parent, attempt, pause, display) => mountPark(parent, attempt, pause, display, art.bow),
    id => new KitchenAttempt(id),
    (parent, attempt, solved, changed) => mountKitchen(parent, attempt, solved, changed, art.saucer),
    params.get('journey')?.toLowerCase() ?? null,
    (scene, onFlip) => mountPhoto(scene, params.has('photo') ? selectPhoto(params.get('photo')) : giftKit.photo, onFlip),
    mountKiosk, card => mountClue(card, giftKit.clue), giftKit.bonusPhoto, mountWorkshop,
    { edition, version: giftKit.version, images: art, dudu: new URL('../assets/dudu.png', import.meta.url).href, preview: !!preview, photo: params.get('photo') ?? undefined },
    houses,
  )
}
