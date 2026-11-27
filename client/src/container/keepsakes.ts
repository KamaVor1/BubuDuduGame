export function keepsakeEdition(name: string | null) {
  return name === 'alternate' ? 'alternate' : 'classic'
}

export function selectKeepsakes(name: string | null) {
  if (keepsakeEdition(name) === 'alternate') return {
    saucer: new URL('../assets/saucer-alternate.png', import.meta.url).href,
    strawberry: new URL('../assets/strawberry-alternate.png', import.meta.url).href,
    key: new URL('../assets/key-alternate.png', import.meta.url).href,
    bow: new URL('../assets/bow-alternate.png', import.meta.url).href,
  }
  return {
    saucer: new URL('../assets/saucer-classic.png', import.meta.url).href,
    strawberry: new URL('../assets/strawberry-classic.png', import.meta.url).href,
    key: new URL('../assets/key-classic.png', import.meta.url).href,
    bow: new URL('../assets/bow-classic.png', import.meta.url).href,
  }
}
