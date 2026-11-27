import { asset } from 'virtual:gift-kit-assets'
import type { PhotoSet } from '../domain/photo.ts'

type Keepsake = 'saucer' | 'strawberry' | 'key' | 'bow'
type GiftKit = {
  id: string
  version: string
  keepsakes: Record<Keepsake, string>
  photo: PhotoSet
  bonusPhoto: PhotoSet
  clue: { label: string; transcript: string; recording: string }
}

// Vite embeds the validated public manifest for this build.
declare const __GIFT_KIT__: GiftKit


const photo = (p: PhotoSet): PhotoSet => ({ ...p, image: asset(p.image) })

export function selectedGiftKit() {
  const selected = __GIFT_KIT__
  return {
    id: selected.id,
    version: selected.version,
    keepsakes: {
      saucer: asset(selected.keepsakes.saucer), strawberry: asset(selected.keepsakes.strawberry),
      key: asset(selected.keepsakes.key), bow: asset(selected.keepsakes.bow),
    },
    photo: photo(selected.photo),
    bonusPhoto: photo(selected.bonusPhoto),
    clue: { ...selected.clue, recording: asset(selected.clue.recording) },
  }
}
