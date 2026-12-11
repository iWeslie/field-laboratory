// pitch detection for the amp's tuner (parity B17, manual p.12: T2 on the amp screen): the yin method (cumulative
// mean normalised difference, absolute threshold, parabolic interpolation) over the input's latest samples. pure,
// node-testable; the device layer feeds it the input bus through an analyser.

export interface PitchReading {
  /** fundamental (Hz) */
  hz: number
  /** 0..1, how periodic the window is (1 − the yin dip) */
  clarity: number
  /** rms of the window */
  rms: number
}

export interface PitchOptions {
  minHz?: number
  maxHz?: number
  /** yin's absolute threshold */
  threshold?: number
  /** below this rms the window is silence */
  gate?: number
}

/** the fundamental of `buf` (mono samples at `sr`), or null for silence / noise. needs at least two periods of the
 *  lowest pitch plus the integration window: 82 Hz (a guitar's low e) at 48 kHz fits in 2048 samples */
export function detectPitch(buf: ArrayLike<number>, sr: number, o: PitchOptions = {}): PitchReading | null {
  const minHz = o.minHz ?? 50
  const maxHz = o.maxHz ?? 2000
  const threshold = o.threshold ?? 0.15
  const gate = o.gate ?? 0.01
  const n = buf.length
  let ss = 0
  for (let i = 0; i < n; i++) ss += buf[i] * buf[i]
  const rms = Math.sqrt(ss / Math.max(1, n))
  if (!(rms >= gate)) return null
  const tauMin = Math.max(2, Math.floor(sr / maxHz))
  const tauMax = Math.min(Math.floor(sr / minHz), Math.floor(n / 2))
  if (tauMax <= tauMin + 2) return null
  const w = Math.min(n - tauMax, 1024)
  const d = new Float32Array(tauMax + 2)
  for (let tau = 1; tau <= tauMax + 1 && tau + w <= n; tau++) {
    let s = 0
    for (let j = 0; j < w; j++) {
      const x = buf[j] - buf[j + tau]
      s += x * x
    }
    d[tau] = s
  }
  // cumulative mean normalised difference
  const c = new Float32Array(tauMax + 2)
  c[0] = 1
  let run = 0
  for (let tau = 1; tau <= tauMax + 1; tau++) {
    run += d[tau]
    c[tau] = run > 0 ? (d[tau] * tau) / run : 1
  }
  let best = -1
  for (let tau = tauMin; tau <= tauMax; tau++) {
    if (c[tau] < threshold) {
      while (tau + 1 <= tauMax && c[tau + 1] < c[tau]) tau++
      best = tau
      break
    }
  }
  if (best < 0) {
    // no dip under the threshold: the deepest one, if it is still clearly periodic
    let m = Infinity
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (c[tau] < m) {
        m = c[tau]
        best = tau
      }
    }
    if (m > 0.35) return null
  }
  // parabolic interpolation around the dip
  const a = c[best - 1] ?? c[best]
  const b = c[best]
  const z = c[best + 1] ?? c[best]
  const den = a - 2 * b + z
  const shift = den !== 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - z)) / den)) : 0
  const tau = best + shift
  if (!(tau > 0)) return null
  return { hz: sr / tau, clarity: Math.max(0, Math.min(1, 1 - b)), rms }
}

/** the nearest equal-tempered note (midi number, a4 = 440 Hz) and how far off it the pitch is (cents, ±50) */
export function noteOf(hz: number): { midi: number; cents: number } {
  const m = 69 + 12 * Math.log2(hz / 440)
  const midi = Math.round(m)
  return { midi, cents: (m - midi) * 100 }
}

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']

/** a midi note's name with its octave (e2, a4 …) */
export function noteName(midi: number): string {
  return `${NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`
}
