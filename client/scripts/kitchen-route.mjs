// Top-left cell of each dish before and after each slide in a shortest solution.
const squares = [[14,13],[11,15],[10,11],[8,9],[0,4],[4,8],[1,0],[2,1],[11,7],
  [7,3],[15,11],[13,14],[11,7],[9,10],[8,9],[0,4],[4,8],[1,0]]
export const kitchenRoute = squares.map(([from, to]) => {
  const row = Math.floor(from / 4), col = from % 4
  return [row, col, Math.floor(to / 4) - row, to % 4 - col]
})
