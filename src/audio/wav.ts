// a plain pcm wav file (parity B11: mixdown side a / b, the browser's stand-in for the field's 6-minute audio files)

/** 16-bit stereo pcm from interleaved-free channel chunks (int16 per channel, equal lengths) */
export function wavFromInt16(left: Int16Array[], right: Int16Array[], sampleRate: number): Blob {
  let frames = 0
  for (const c of left) frames += c.length
  const bytes = frames * 4
  const head = new ArrayBuffer(44)
  const v = new DataView(head)
  const str = (o: number, s: string): void => {
    for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i))
  }
  str(0, 'RIFF')
  v.setUint32(4, 36 + bytes, true)
  str(8, 'WAVE')
  str(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 2, true)
  v.setUint32(24, sampleRate, true)
  v.setUint32(28, sampleRate * 4, true)
  v.setUint16(32, 4, true)
  v.setUint16(34, 16, true)
  str(36, 'data')
  v.setUint32(40, bytes, true)
  const parts: BlobPart[] = [head]
  for (let k = 0; k < left.length; k++) {
    const l = left[k]
    const r = right[k] ?? l
    const out = new Int16Array(l.length * 2)
    for (let i = 0; i < l.length; i++) {
      out[i * 2] = l[i]
      out[i * 2 + 1] = r[i]
    }
    parts.push(out)
  }
  return new Blob(parts, { type: 'audio/wav' })
}

/** float −1..1 → int16 (clipped, dithered by rounding) */
export function toInt16(f: Float32Array): Int16Array {
  const out = new Int16Array(f.length)
  for (let i = 0; i < f.length; i++) {
    const x = Math.max(-1, Math.min(1, f[i]))
    out[i] = Math.round(x < 0 ? x * 32768 : x * 32767)
  }
  return out
}

/** the header fields back (tests) */
export function readWavHeader(buf: ArrayBuffer): {
  channels: number
  sampleRate: number
  bits: number
  frames: number
} {
  const v = new DataView(buf)
  const channels = v.getUint16(22, true)
  const bits = v.getUint16(34, true)
  return { channels, sampleRate: v.getUint32(24, true), bits, frames: v.getUint32(40, true) / (channels * (bits / 8)) }
}
