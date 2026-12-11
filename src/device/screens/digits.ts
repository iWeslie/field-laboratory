// big readouts as the manual sets them: the monoline numerals (type.ts) placed on a fixed pitch, so a
// counting value never jitters, with roomy colons and points ("04:20:00", "176.8", "1.4:1", "100%").
import { drawText, textWidth } from './type'

type Ctx = CanvasRenderingContext2D

/** cell width of a character as a fraction of the digit pitch */
function adv(ch: string): number {
  switch (ch) {
    case '1':
      return 0.4
    case ':':
      return 0.67
    case '.':
      return 0.5
    case ' ':
      return 0.5
    case '%':
      return 1
    default:
      return 1
  }
}

/** width of `s` drawn by spaced() at this pitch */
export function spacedWidth(s: string, pitch: number): number {
  let w = 0
  for (let i = 0; i < s.length; i++) w += adv(s[i]) * pitch
  return w
}

/**
 * draw `s` with its inked top at `top`; `cap` = numeral height in px, `pitch` = cell width of one digit.
 * each digit is widened to fill 0.88 of its cell like the manual's round numerals. returns the width.
 */
export function spaced(
  ctx: Ctx,
  s: string,
  x: number,
  top: number,
  cap: number,
  color: string,
  pitch: number,
  align: 'left' | 'center' | 'right' = 'center',
  lw = 1.2,
): number {
  const total = spacedWidth(s, pitch)
  let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x
  const zero = textWidth('0', cap, { lw, figures: true })
  const sx = zero > 0 ? Math.max(0.8, Math.min(1.35, (0.88 * pitch) / zero)) : 1
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    const a = adv(ch) * pitch
    const mid = cx + a / 2
    if (ch === ':' || ch === '.') {
      ctx.fillStyle = color
      ctx.beginPath()
      const r = lw * 0.78
      if (ch === ':') {
        ctx.moveTo(mid + r, top + cap * 0.27)
        ctx.arc(mid, top + cap * 0.27, r, 0, Math.PI * 2)
        ctx.moveTo(mid + r, top + cap * 0.74)
        ctx.arc(mid, top + cap * 0.74, r, 0, Math.PI * 2)
      } else {
        ctx.moveTo(mid + r, top + cap - r)
        ctx.arc(mid, top + cap - r, r, 0, Math.PI * 2)
      }
      ctx.fill()
    } else if (ch !== ' ') {
      const k = ch === '1' ? 1 : sx
      ctx.save()
      ctx.translate(mid, 0)
      ctx.scale(k, 1)
      drawText(ctx, ch, 0, top, cap, color, { align: 'center', lw: lw / Math.sqrt(k), figures: true })
      ctx.restore()
    }
    cx += a
  }
  return total
}
