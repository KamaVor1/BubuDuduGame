import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { PNG } from 'pngjs'
import { assets, loadGiftKit, roles, validateGiftKit } from '../scripts/gift-kit.mjs'
import { renderTag } from '../scripts/print-tag.mjs'

/** @Description Каждый комплект содержит своё приглашение на свидание, пустая строка блокирует сборку. */
test('bothKitsIncludeReadableDateCoupons', () => {
  const titles = new Set(), invitations = new Set()
  for (const id of ['classic', 'alternate']) {
    const { publicKit, finale, privateDir } = loadGiftKit(id)
    titles.add(publicKit.post.title)
    invitations.add(publicKit.post.invitation)
    for (const field of ['title', 'invitation']) {
      const kit = { ...publicKit, post: { ...publicKit.post, [field]: ' ' } }
      assert.throws(() => validateGiftKit(kit, finale, privateDir), new RegExp('post\\.' + field))
    }
  }
  assert.equal(titles.size, 2)
  assert.equal(invitations.size, 2)
})

/** @Description Оба набора связывают фото, область Дуду, бонус, запись и финал, а бирка сохраняет ноль и повтор. */
test('bothKitsProduceMatchingShuffledTags', async () => {
  const classic = loadGiftKit('classic').publicKit
  const alternate = loadGiftKit('alternate').publicKit
  for (const field of ['image', 'dudu']) assert.notDeepEqual(classic.photo[field], alternate.photo[field])
  assert.notEqual(classic.bonusPhoto.image, alternate.bonusPhoto.image)
  for (const id of ['heart', 'hug', 'ride']) assert.notEqual(classic.capsules[id].image, alternate.capsules[id].image)
  assert.notEqual(classic.clue.recording, alternate.clue.recording)
  assert.notEqual(classic.clue.transcript, alternate.clue.transcript)
  for (const kit of [classic, alternate]) {
    const html = await renderTag(kit, '0557')
    const bytes = await Promise.all(roles.map(role => readFile(new URL(kit.keepsakes[role], assets), 'base64')))
    const matches = [...html.matchAll(/<img src="data:image\/png;base64,([^"]+)"[^>]*><figcaption>(\d)<\/figcaption>/g)]
    const order = matches.map(([, image]) => bytes.indexOf(image))
    assert.deepEqual(order.toSorted(), [0, 1, 2, 3])
    assert.notDeepEqual(order, [0, 1, 2, 3])
    for (const [index, match] of matches.entries()) assert.equal(match[2], '0557'[order[index]])
  }
})

/** @Description До печати автор получает имя пропущенного рисунка или причину отказа для неверной комбинации. */
test('incompleteGiftsIdentifyTheInvalidField', async () => {
  const { publicKit, privateDir, finale } = loadGiftKit()
  for (const digits of ['055', '05577', '0a57', 557]) await assert.rejects(renderTag(publicKit, digits), /четыре цифры/)
  delete publicKit.keepsakes.bow
  assert.throws(() => validateGiftKit(publicKit, finale, privateDir), /keepsakes\.bow/)
})

async function sample(t, prefix, extension, data) {
  const name = prefix + '-' + randomUUID() + extension
  const file = new URL(name, assets)
  await writeFile(file, data, { flag: 'wx' })
  t.after(() => unlink(file))
  return name
}

/** @Description Повторный рисунок даже после перекодирования, оборванные медиа и небезопасная версия блокируют подготовку. */
test('validationRejectsDamagedMediaDuplicatePixelsAndUnsafeVersions', async t => {
  const { publicKit, privateDir, finale } = loadGiftKit()
  const verify = (kit, material = finale) => validateGiftKit(kit, material, privateDir)
  for (const version of ['подарок', '../x', 'bad\r\nheader', '.', '', '/']) {
    assert.throws(() => verify({ ...publicKit, version }, { ...finale, version }), /version/)
  }
  const png = await readFile(new URL(publicKit.keepsakes.key, assets))
  const duplicate = await sample(t, 'key', '.png', PNG.sync.write(PNG.sync.read(png), { deflateLevel: 1 }))
  assert.throws(() => verify({ ...publicKit, keepsakes: { ...publicKit.keepsakes, bow: duplicate } }), /отдельный рисунок/)
  const brokenPng = await sample(t, 'key', '.png', png.subarray(0, -12))
  assert.throws(() => verify({ ...publicKit, keepsakes: { ...publicKit.keepsakes, key: brokenPng } }), /keepsakes.key/)
  const jpg = await readFile(new URL(publicKit.photo.image, assets))
  const brokenPhoto = await sample(t, 'photo', '.jpg', jpg.subarray(0, 100))
  assert.throws(() => verify({ ...publicKit, photo: { ...publicKit.photo, image: brokenPhoto } }), /photo.image/)
  const wav = await readFile(new URL(publicKit.clue.recording, assets))
  const empty = Buffer.from(wav.subarray(0, 44))
  empty.writeUInt32LE(36, 4)
  empty.writeUInt32LE(0, 40)
  for (const buffer of [empty, wav.subarray(0, wav.length - 8)]) {
    const recording = await sample(t, 'clue', '.wav', buffer)
    assert.throws(() => verify({ ...publicKit, clue: { ...publicKit.clue, recording } }), /clue.recording/)
  }
})

/** @Description Сборка включает выбранную запись и демооформление, посторонняя запись и рисунок исключены. */
test('assetBuildOnlyEmitsSelectedAndLegacyMedia', async t => {
  const { publicKit } = loadGiftKit()
  const privatePicture = await sample(t, 'key', '.png', Buffer.from('private unused png'))
  const client = new URL('../', import.meta.url)
  const { output } = await build({ root: fileURLToPath(client), configLoader: 'native', logLevel: 'silent', build: {
    write: false, assetsInlineLimit: 0, rollupOptions: { preserveEntrySignatures: 'strict', input: {
      kit: fileURLToPath(new URL('src/container/gift-kit.ts', client)),
      preview: fileURLToPath(new URL('src/container/keepsakes.ts', client)),
    } },
  } })
  const files = output.filter(entry => entry.type === 'asset').flatMap(entry => entry.names)
  assert.ok(files.includes(publicKit.clue.recording))
  for (const card of Object.values(publicKit.capsules)) assert.ok(files.includes(card.image))
  assert.ok(files.includes('bow-classic.png') && files.includes('bow-alternate.png'))
  assert.ok(!files.includes(privatePicture))
  const unusedRecording = publicKit.clue.recording === 'kiosk-demo.wav' ? 'kiosk-bells.wav' : 'kiosk-demo.wav'
  assert.ok(!files.includes(unusedRecording))
})
