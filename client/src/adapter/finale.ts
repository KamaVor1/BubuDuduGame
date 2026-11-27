import { newActionId } from './journey.ts'

const cacheName = 'bubu-finale-pages-v1'
const templateVersion = '9'
const slot = '<script type="application/json" id="bundle"></script>'
const materialNames = ['riddle', 'hint', 'postcard'] as const
type MaterialName = typeof materialNames[number]
const items = ['saucer', 'strawberry', 'key', 'bow'] as const
type Images = Record<typeof items[number], string>
export type FinaleArt = { edition: string; version?: string; images: Images; dudu?: string; photo?: string; preview?: boolean }
export type FinaleBundle = {
  journeyId: string
  version: string
  latitude: string
  longitude: string
  materials: Record<MaterialName, string>
  postcardImage: string
}

export function returnPath(id: string) {
  return '/?journey=' + encodeURIComponent(id.toLowerCase()) + '&finale=1'
}

export async function hasSavedFinale(id: string) {
  if (!window.caches || !navigator.serviceWorker?.controller) return false
  return !!await caches.match(returnPath(id), { cacheName })
}

const progressKey = (id: string) => 'bubu-finale-progress:' + id.toLowerCase()
const readProgress = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as
  { stage: 'at-box' | 'postcard'; pending?: string } | null

export async function resumeCachedFinale(id: string) {
  const progress = readProgress(progressKey(id))
  if ((progress?.stage === 'at-box' || progress?.stage === 'postcard') && await hasSavedFinale(id)) {
    location.replace(returnPath(id))
  }
}

export async function resumeFinale(id: string, confirmed: boolean, art: FinaleArt) {
  const key = progressKey(id)
  const explicitlyRequested = new URLSearchParams(location.search).has('prepareFinale')
  if (!supportsOfflineFinale()) {
    if (!explicitlyRequested && !confirmed && !localStorage.getItem(key + ':found') && !readProgress(key)) return false
    location.replace(await prepareOnlineFinale(id, art, confirmed))
    return true
  }
  const path = returnPath(id)
  if (explicitlyRequested) {
    location.replace(await prepareFinale(id, art))
    return true
  }
  const saved = window.caches && await caches.match(path, { cacheName })
  if (!saved && !confirmed) return false
  const local = readProgress(key)
  // An explicit edition change reopens the envelope so the player can prepare
  // the new illustrations or use the previously verified offline copy.
  const savedEdition = saved?.headers.get('X-Finale-Art')
  if (!confirmed && saved && savedEdition !== art.edition && new URLSearchParams(location.search).has('art')) return false
  if (!saved) await prepareFinale(id, art)
  else if ((!savedEdition || savedEdition === art.edition) &&
      (saved.headers.get('X-Finale-Template') !== templateVersion ||
       (art.version && saved.headers.get('X-Finale-Version') !== art.version))) {
    try {
      await prepareFinale(id, art)
    } catch {
      // A failed upgrade leaves the verified page available at the same path.
    }
  }
  if (!confirmed && !local) return false
  if (confirmed) {
    await navigator.locks.request(key, () => {
      const current = readProgress(key)
      if (current?.stage !== 'postcard' || current.pending)
        localStorage.setItem(key, JSON.stringify({ stage: 'postcard' }))
    })
  }
  location.replace(path)
  return true
}

async function download(path: string) {
  let response: Response
  try {
    response = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  } catch {
    throw Error('Загрузка прервалась. Проверь подключение к сети.')
  }
  if (!response.ok) throw Error('Не удалось загрузить комплект.')
  return response
}

const finaleEndpoint = (id: string) => '/api/journeys/' + encodeURIComponent(id) + '/finale'

async function readManifest(id: string) {
  const path = finaleEndpoint(id)
  const { version, latitude, longitude } = await (await download(path)).json()
  const coordinate = /^[+-]?\d{1,3}\.\d{5,6}$/
  if (typeof version !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(version) ||
      !coordinate.test(latitude) || !coordinate.test(longitude))
    throw Error('Не удалось прочитать бланк.')
  return { version, latitude, longitude }
}

export async function loadBundle(id: string, manifest?: Pick<FinaleBundle, 'version' | 'latitude' | 'longitude'>): Promise<FinaleBundle> {
  const { version, latitude, longitude } = manifest ?? await readManifest(id)
  const path = finaleEndpoint(id)
  const materials = {} as Record<MaterialName, string>
  let postcardImage = ''
  await Promise.all(materialNames.map(async name => {
    const { text, image } = await (await download(path + '/' + encodeURIComponent(version) + '/' + name)).json()
    if (name === 'postcard') {
      if (typeof image !== 'string' || !image.startsWith('data:image/png;base64,'))
        throw Error('В комплекте отсутствует рисунок открытки.')
      postcardImage = image
    }
    if (typeof text !== 'string' || !text.trim()) throw Error('Один из материалов пуст.')
    materials[name] = text
  }))
  return { journeyId: id.toLowerCase(), version, latitude, longitude, materials, postcardImage }
}

async function enableReturn() {
  if (!navigator.serviceWorker || !window.caches || !navigator.locks)
    throw Error('Для сохранения открой личную ссылку в браузере по HTTPS или через localhost.')
  await navigator.serviceWorker.register('/finale-worker.js')
  if (!navigator.serviceWorker.controller) {
    await new Promise<void>((resolve, reject) => {
      const worker = navigator.serviceWorker
      const timeout = window.setTimeout(() => {
        worker.removeEventListener('controllerchange', controlled)
        reject(Error('Не удалось включить экран возврата.'))
      }, 12000)
      function controlled() {
        if (!worker.controller) return
        clearTimeout(timeout)
        worker.removeEventListener('controllerchange', controlled)
        resolve()
      }
      worker.addEventListener('controllerchange', controlled)
      controlled()
    })
  }
}

async function saveImage(source: string) {
  const blob = await (await download(source)).blob()
  try {
    if (blob.type !== 'image/png') throw Error()
    const bitmap = await createImageBitmap(blob)
    bitmap.close()
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let binary = ''
    for (const byte of bytes) binary += String.fromCharCode(byte)
    return 'data:image/png;base64,' + btoa(binary)
  } catch {
    throw Error('Не удалось прочитать рисунок воспоминания.')
  }
}

async function saveImages(sources: Images) {
  const images = {} as Images
  await Promise.all(items.map(async item => { images[item] = await saveImage(sources[item]) }))
  return images
}

function supportsOfflineFinale() {
  return !!(window.caches && navigator.serviceWorker && navigator.locks)
}

function fieldParams(id: string, art: FinaleArt) {
  const params = new URLSearchParams({ journey: id.toLowerCase() })
  if (art.preview) params.set('art', art.edition)
  if (art.photo) params.set('photo', art.photo)
  return params
}

async function prepareOnlineFinale(id: string, art: FinaleArt, confirmed: boolean) {
  const bundle = await loadBundle(id)
  if (art.version && bundle.version !== art.version) throw Error('Версии игры и финала различаются. Обнови страницу.')
  const params = fieldParams(id, art)
  sessionStorage.setItem('bubu-online-finale-v8:' + bundle.journeyId, JSON.stringify({
    ...bundle, images: art.images, dudu: art.dudu, fieldPath: '/?' + params + '#field', online: true, confirmed, actionId: newActionId(),
  }))
  return '/finale-return.html?' + params
}

export async function prepareFinale(id: string, art: FinaleArt, confirmed = false) {
  if (!supportsOfflineFinale()) return prepareOnlineFinale(id, art, confirmed)
  await enableReturn()
  const path = returnPath(id)
  await navigator.locks.request(path, async () => {
    const cache = await caches.open(cacheName)
    const manifest = await readManifest(id)
    if (art.version && art.version !== manifest.version) throw Error('Версии игры и финала различаются. Обнови страницу.')
    const current = await cache.match(path)
    const fieldPath = '/?' + fieldParams(id, art) + '#field'
    if (current?.headers.get('X-Finale-Template') === templateVersion &&
        current.headers.get('X-Finale-Version') === manifest.version &&
        current.headers.get('X-Finale-Art') === art.edition &&
        current.headers.get('X-Finale-Field') === fieldPath) return
    const bundle = { ...await loadBundle(id, manifest), images: await saveImages(art.images), dudu: art.dudu && await saveImage(art.dudu), fieldPath }
    try {
      const bytes = Uint8Array.from(atob(bundle.postcardImage.slice('data:image/png;base64,'.length)), char => char.charCodeAt(0))
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
      bitmap.close()
    } catch {
      throw Error('Не удалось прочитать рисунок открытки.')
    }
    const template = await (await download('/finale-return.html')).text()
    if (!template.includes(slot) || !template.trimEnd().endsWith('<!-- finale-return-complete -->'))
      throw Error('Не удалось загрузить экран возврата.')
    const json = JSON.stringify(bundle).replaceAll('<', '\\u003c')
    // The prepared finale must also be readable when opened with no network.
    const dialogue = await (await download('/dialogue.js')).text()
    if (!dialogue.trimEnd().endsWith('})()')) throw Error('Не удалось загрузить диалоги.')
    const html = template.replace('<script defer src="/dialogue.js"></script>',
      () => '<script>document.addEventListener("DOMContentLoaded", () => {\n' + dialogue + '\n})</script>')
      .replace(slot, () => slot.replace('</script>', () => json + '</script>'))
    const staging = path + '&verify=1'
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Referrer-Policy': 'no-referrer',
      'X-Finale-Version': bundle.version, 'X-Finale-Art': art.edition, 'X-Finale-Template': templateVersion, 'X-Finale-Field': fieldPath }
    try {
      await cache.put(staging, new Response(html, { headers }))
      const verified = await download(staging)
      if (await verified.text() !== html) throw Error('Не удалось проверить сохранение.')
      await cache.put(path, new Response(html, { headers }))
    } catch (error) {
      if (error instanceof Error && /[а-яё]/i.test(error.message)) throw error
      throw Error('Не удалось записать комплект. Проверь свободное место на устройстве.')
    } finally {
      await cache.delete(staging)
    }
  })
  return path
}
