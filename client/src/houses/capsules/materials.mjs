export function materials(cards, { required, file }) {
  const keys = ['heart', 'hug', 'ride']
  const names = keys.map(key => {
    const card = cards?.[key]
    required(card?.caption, 'capsules.' + key + '.caption')
    return card.image
  })
  const photos = names.map((name, i) => file(name, '.jpg', 'capsules.' + keys[i] + '.image'))
  if (Object.keys(cards).length !== keys.length || new Set(photos).size !== keys.length)
    throw Error('Для автомата нужны три разные фотографии')
  return names
}
