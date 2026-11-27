import { readFileSync } from 'node:fs'

export function materials(film, { assets, required }) {
  required(film?.title, 'cinema.title')
  required(film.caption, 'cinema.caption')
  const name = required(film.video, 'cinema.video')
  if (!/^[a-zA-Z0-9_-]+\.webm$/.test(name)) throw Error('Неверное имя файла cinema.video')
  const data = readFileSync(new URL(name, assets))
  if (!data.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) || !data.subarray(4, 128).includes('webm'))
    throw Error('Неверный формат cinema.video (' + name + ')')
  return [name]
}
