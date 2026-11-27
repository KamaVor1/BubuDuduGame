export type AttemptResult =
  | { sceneId: 'kitchen'; attemptId: number }
  | { sceneId: 'cafe'; attemptId: number }
  | { sceneId: 'park'; attemptId: number; bonusPhoto: boolean }

export type CafeResult = Extract<AttemptResult, { sceneId: 'cafe' }>
export type KitchenResult = Extract<AttemptResult, { sceneId: 'kitchen' }>
