// small display helpers shared by the pages, so compose and the song page print the same numbers.

/** song swing (0..0.5) as the orange-encoder percentage (0..100), the scale compose shows */
export function swingPercent(swing: number): number {
  const v = Number.isFinite(swing) ? swing / 0.5 : 0
  return Math.round(Math.min(1, Math.max(0, v)) * 100)
}
