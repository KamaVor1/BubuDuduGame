import { readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { PNG } from 'pngjs'
import jpeg from 'jpeg-js'

const server = new URL('../../src/main/resources/gift-kits/', import.meta.url)
const manifests = new URL('../src/container/kits/', import.meta.url)
export const assets = new URL('../src/assets/', import.meta.url)
export const roles = ['saucer', 'strawberry', 'key', 'bow']
const houses = new URL('../src/houses/', import.meta.url)
const require = createRequire(import.meta.url)
const houseModules = readdirSync(houses, { withFileTypes: true }).filter(entry => entry.isDirectory())
  .map(({ name }) => ({ name, materials: require(fileURLToPath(new URL(name + '/materials.mjs', houses))).materials }))

function required(value, field) {
  if (typeof value !== 'string' || !value.trim()) throw Error('Не заполнено поле ' + field)
  return value
}

// Read RIFF chunks including padding and require at least one complete sample frame.
function validateWave(data) {
  if (data.toString('ascii', 0, 4) !== 'RIFF' || data.readUInt32LE(4) + 8 !== data.length ||
      data.toString('ascii', 8, 12) !== 'WAVE') throw Error()
  let frameSize = 0, samples = 0
  for (let offset = 12; offset < data.length;) {
    const type = data.toString('ascii', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    const start = offset + 8
    offset = start + size + (size % 2)
    if (offset > data.length) throw Error()
    if (type === 'fmt ') {
      if (size < 16) throw Error()
      const codec = data.readUInt16LE(start), channels = data.readUInt16LE(start + 2)
      const rate = data.readUInt32LE(start + 4), bits = data.readUInt16LE(start + 14)
      const widths = codec === 1 ? [8, 16, 24, 32] : codec === 3 ? [32, 64] : []
      frameSize = data.readUInt16LE(start + 12)
      if (!channels || !rate || !widths.includes(bits) || frameSize !== channels * bits / 8 ||
          data.readUInt32LE(start + 8) !== rate * frameSize) throw Error()
    } else if (type === 'data') samples = size
  }
  if (!frameSize || !samples || samples % frameSize) throw Error()
}

function file(base, name, extension, field) {
  required(name, field)
  if (!/^[a-zA-Z0-9_-]+\.[a-zA-Z0-9]+$/.test(name) || !name.endsWith(extension))
    throw Error('Неверное имя файла ' + field)
  try {
    const data = readFileSync(new URL(name, base))
    if (extension === '.png') {
      const png = PNG.sync.read(data)
      return createHash('sha256').update(png.width + 'x' + png.height + ':').update(png.data).digest('hex')
    }
    if (extension === '.jpg') {
      const pixels = jpeg.decode(data, { tolerantDecoding: false, useTArray: true })
      return createHash('sha256').update(pixels.data).digest('hex')
    }
    else validateWave(data)
  } catch { throw Error('Не удалось прочитать ' + field + ' (' + name + ')') }
}

export function validateGiftKit(kit, finale, privateDir) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(required(kit.version, 'version')))
    throw Error('Недопустимое значение version')
  if (kit.version !== finale.version) throw Error('Версии комплекта и финала различаются')
  const pictures = roles.map(role => file(assets, kit.keepsakes?.[role], '.png', 'keepsakes.' + role))
  if (new Set(pictures).size !== roles.length)
    throw Error('Каждому предмету нужен отдельный рисунок')
  for (const field of ['photo', 'bonusPhoto']) {
    const photo = kit[field]
    file(assets, photo?.image, '.jpg', field + '.image')
    required(photo.description, field + '.description')
    const { x, y, width, height } = photo.dudu ?? {}
    if (![x,y,width,height].every(Number.isFinite) || x < 0 || y < 0 || width <= 0 || height <= 0 ||
        x + width > 1 || y + height > 1) throw Error('Неверная область ' + field + '.dudu')
  }
  file(assets, kit.clue?.recording, '.wav', 'clue.recording')
  required(kit.clue.label, 'clue.label')
  required(kit.clue.transcript, 'clue.transcript')
  for (const [field, limit] of [['latitude', 90], ['longitude', 180]]) {
    if (!/^[+-]?\d{1,3}\.\d{5,6}$/.test(required(finale[field], field)) || Math.abs(Number(finale[field])) > limit)
      throw Error('Неверная координата ' + field)
  }
  for (const field of ['riddle', 'hint', 'postcard']) required(finale[field], field)
  file(privateDir, finale.postcardImage, '.png', 'postcardImage')
  return houseModules.flatMap(({ name, materials }) => materials(kit[name], {
    assets, required, file: (name, extension, field) => file(assets, name, extension, field),
  }))
}

export function loadGiftKit(id = readFileSync(new URL('selected.txt', server), 'utf8').trim()) {
  if (!/^[a-z0-9-]+$/.test(id)) throw Error('Неверное имя комплекта')
  const privateDir = new URL(id + '/', server)
  const kit = JSON.parse(readFileSync(new URL(id + '.json', manifests), 'utf8'))
  for (const { name } of houseModules) kit[name] = JSON.parse(readFileSync(new URL(name + '/kits/' + id + '.json', houses), 'utf8'))
  const finale = JSON.parse(readFileSync(new URL('finale.json', privateDir), 'utf8'))
  const houseMedia = validateGiftKit(kit, finale, privateDir)
  return { publicKit: { ...kit, id }, finale, privateDir, houseMedia }
}
