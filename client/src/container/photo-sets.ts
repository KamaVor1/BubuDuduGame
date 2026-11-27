import type { PhotoSet } from '../domain/photo.ts'

const picnic: PhotoSet = {
  image: new URL('../assets/photo-picnic.jpg', import.meta.url).href,
  description: 'Дуду с красной бабочкой на клетчатом пледе у пруда.',
  dudu: { x: 0.585, y: 0.33, width: 0.29, height: 0.55 },
}

const bakery: PhotoSet = {
  image: new URL('../assets/photo-bakery.jpg', import.meta.url).href,
  description: 'Дуду сидит возле весов и клубничного торта в пекарне.',
  dudu: { x: 0.1, y: 0.345, width: 0.3, height: 0.5 },
}

export function selectPhoto(name: string | null): PhotoSet {
  return name === 'bakery' ? bakery : picnic
}
