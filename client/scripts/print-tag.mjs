import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { assets, loadGiftKit, roles } from './gift-kit.mjs'

const printOrder = ['key', 'bow', 'strawberry', 'saucer']
const labels = { key: 'Клавиша', bow: 'Бант', strawberry: 'Клубника', saucer: 'Блюдце' }
export async function renderTag(kit, digits) {
  if (typeof digits !== 'string' || !/^\d{4}$/.test(digits))
    throw Error('Для замка нужны ровно четыре цифры в игровом порядке.')
  const pairs = await Promise.all(printOrder.map(async role => {
    const image = (await readFile(new URL(kit.keepsakes[role], assets))).toString('base64')
    return '<figure><img src="data:image/png;base64,' + image + '" alt="' + labels[role] +
      '"><figcaption>' + digits[roles.indexOf(role)] + '</figcaption></figure>'
  }))
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Бирка Дуду</title>
<style>@page{margin:15mm}article{width:82mm;padding:5mm;border:1px dashed;font:6mm Georgia,serif;break-inside:avoid}
h1{font-size:6mm;margin:0 0 4mm}.items{display:grid;grid-template-columns:1fr 1fr;gap:3mm}
figure{margin:0;display:flex;align-items:center;gap:3mm}img{width:18mm;height:18mm;object-fit:contain}
figcaption{font:bold 8mm sans-serif}</style><article><h1>Наши воспоминания</h1><div class="items">${pairs.join('')}</div></article></html>`
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { publicKit } = loadGiftKit()
  const input = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const digits = await input.question('Цифры замка (блюдце → клубника → клавиша → бант): ')
    const html = await renderTag(publicKit, digits.replace(/^\uFEFF/, ''))
    const dir = new URL('../../build/private-gift/', import.meta.url)
    await mkdir(dir, { recursive: true })
    const target = new URL('tag.html', dir)
    await writeFile(target, html)
    console.log(fileURLToPath(target))
  } finally { input.close() }
}
