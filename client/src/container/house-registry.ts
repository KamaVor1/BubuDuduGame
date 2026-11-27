import type { House } from '../adapter/houses.ts'

export const houses = Object.values(import.meta.glob<House>('../houses/*/index.ts', { eager: true, import: 'house' }))
