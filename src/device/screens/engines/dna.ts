// dna: a row of hex tiles (the generated wave bytes, read as the unit's "CPU ID") on stems, like a gel; the bytes
// come from wave number (ochre) and wave modifier (gray) only. filter (blue) on the left, noise (orange) bar.
// not captured on video, so nothing moves with the notes (no invented motion).
import type { Frame, ScreenMemory } from '../draw'
import { K, dot, hash, lbl, seg } from '../kit'

type Ctx = CanvasRenderingContext2D

const N = 13
const HEX = '0123456789ABCDEF'
const TILE = ['#283b51', '#999c9a', '#7e5f3c', '#dc3c2a'] as const
const INK = [K.cream, '#141414', K.cream, K.cream] as const

export function drawDna(ctx: Ctx, f: Frame, _m: ScreenMemory): void {
  const wave = Math.floor(f.pv[1] * 31)
  const modi = f.pv[2]
  // geometry measured off the manual's dna page: 13 columns, tall tiles, two depths of lower tiles
  lbl(ctx, 'CPU ID', 158, 33.7, '#33383a', 11.2, 'center')
  lbl(ctx, 'FILTER', 40.4, 85, f.pt[0] > 0.1 ? K.blue : K.blueMid, 10.9, 'center')
  // the filter: tiles nearer the left read clearer as it opens
  const x0 = 80
  const pitch = 12.5
  const TW = 9.3
  const TH = 11.2
  for (let i = 0; i < N; i++) {
    const h = hash(wave * 13.1 + i * 2.7)
    const h2 = hash(wave * 7.7 + i * 5.3 + modi * 3)
    const x = x0 + i * pitch
    const raised = i === Math.floor(hash(wave + 0.5) * N)
    const upY = raised ? 59 : 67.7
    const ci = Math.floor(h * 4)
    const d1 = HEX[Math.floor(h2 * 16)]
    const fade = 0.55 + 0.45 * Math.min(1, f.pv[0] * 1.6 + (1 - i / N) * 0.5)
    ctx.globalAlpha = fade
    ctx.fillStyle = TILE[ci]
    ctx.fillRect(x - TW / 2, upY - TH / 2, TW, TH)
    lbl(ctx, d1, x, upY + 3.6, INK[ci], 10.2, 'center', 300)
    // stem down to a lower tile (or a dark dot), its depth = the byte
    const low = h2 > 0.62 ? 115 : 97.4
    if (h2 > 0.18) {
      seg(ctx, x, upY + TH / 2, x, low - TH / 2, '#3a3d3e', 1)
      const cj = Math.floor(hash(i * 3.3 + wave) * 4)
      const d2 = HEX[Math.floor(hash(h2 * 7) * 16)]
      ctx.fillStyle = TILE[cj]
      ctx.fillRect(x - TW / 2, low - TH / 2, TW, TH)
      lbl(ctx, d2, x, low + 3.6, INK[cj], 10.2, 'center', 300)
    } else {
      seg(ctx, x, upY + TH / 2, x, 78.7, '#3a3d3e', 1)
      dot(ctx, x, 81.4, 3, '#343839')
    }
  }
  ctx.globalAlpha = 1
  // wave number + modifier dots, the noise bar
  dot(ctx, 254.7, 53 + (1 - f.pv[1]) * 12, 3, f.pt[1] > 0.1 ? K.ochre : K.ochreDim)
  dot(ctx, 254.7, 99.3 + (1 - modi) * 12, 3, f.pt[2] > 0.1 ? K.white : '#999c9a')
  seg(ctx, 287.3, 57.3, 287.3, 108.7, '#2a1a20', 1.2)
  const nz = Math.min(1, f.pv[3])
  seg(ctx, 287.3, 108.7 - nz * 51.4, 287.3, 108.7, '#dc3c2a', 1.3)
}
