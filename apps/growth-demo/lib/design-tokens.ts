// Color identifies the skill/group; ornament identifies rarity/rank.
export const BADGE_COLORS = {
 brand: ['#efb39e', '#c44c3c'],
 listening: ['#9dd3a6', '#3f9a62'],
 speaking: ['#c3b1f3', '#7a5bd0'],
 reading: ['#ffd77a', '#e09a1f'],
 writing: ['#f7b3cb', '#d45f8a'],
 phonics: ['#8cc0f2', '#3f7fd0'],
 exploration: ['#8fdbe3', '#2a8f9c'],
 recognition: ['#f6b08f', '#d9694a'],
} as const;
export type BadgeTone = keyof typeof BADGE_COLORS;
export const RARITY_FRAMES = {
 common: { rim: '#ffffff', label: '#8a9099', wings: false, crown: false },
 rare: { rim: '#dfe6ee', label: '#3f7fd0', wings: false, crown: false },
 epic: { rim: '#e4dcff', label: '#7a5bd0', wings: true, crown: false },
 legendary: { rim: '#ffd45c', label: '#e2a224', wings: true, crown: true },
} as const;
export const RANK_COLORS = {
 seed: ['#9fe0d3', '#3b9c8c', '#2a7468'],
 sprout: ['#bfe59a', '#6aa84f', '#4a7f35'],
 leaf: ['#b9b5ff', '#6c63d9', '#4c43b0'],
 tree: ['#efb8ff', '#a85bc9', '#7d3b9c'],
 grove: ['#ffe28a', '#e2a224', '#a86d0b'],
} as const;
export type RankTone = keyof typeof RANK_COLORS;
