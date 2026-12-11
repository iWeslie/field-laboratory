// the element lfo's outside world (parity B9, manual p.30): g-force from the device's tilt — DeviceOrientation where
// the browser has a sensor (phones, tablets), else the mouse stands in (its position across the window, left ↔
// right = tilt) — and the input level (the microphone, asked for only when an element lfo picks mic or sum).
// everything starts lazily and stays quiet in node.

let tilt = 0
let target = 0
let sensor = false
let listening = false
let lastMoveAt = 0

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

function onOrientation(e: DeviceOrientationEvent): void {
  if (e.gamma === null || e.gamma === undefined || !Number.isFinite(e.gamma)) return
  sensor = true
  // roll: ±45° = full scale (the field's g disc tilts with it)
  target = clamp(e.gamma / 45, -1, 1)
}

function onPointer(e: PointerEvent): void {
  if (sensor || typeof window === 'undefined') return
  const w = window.innerWidth || 1
  target = clamp((e.clientX / w) * 2 - 1, -1, 1)
  lastMoveAt = performance.now()
}

/** start following tilt (idempotent). iOS asks for permission inside a gesture: call this from one */
export function listenGforce(): void {
  if (listening || typeof window === 'undefined') return
  listening = true
  const D = (window as unknown as { DeviceOrientationEvent?: { requestPermission?: () => Promise<string> } })
    .DeviceOrientationEvent
  try {
    if (D && typeof D.requestPermission === 'function') void D.requestPermission().catch(() => undefined)
  } catch {
    /* not in a gesture: the mouse stands in */
  }
  window.addEventListener('deviceorientation', onOrientation)
  window.addEventListener('pointermove', onPointer, { passive: true })
}

/** -1..1, smoothed (call once per lfo tick with the tick's seconds) */
export function gforce(dt: number): number {
  const k = 1 - Math.exp(-Math.max(0, dt) / 0.08)
  tilt += (target - tilt) * k
  return tilt
}

/** the tilt as drawn (no smoothing step) */
export function gforceShown(): number {
  return tilt
}

/** a real tilt sensor answered (else the mouse stands in) */
export function hasSensor(): boolean {
  return sensor
}

/** for tests / harnesses: set the tilt the mouse would */
export function setTilt(v: number): void {
  target = clamp(v, -1, 1)
  lastMoveAt = typeof performance !== 'undefined' ? performance.now() : 0
}

export function lastTiltMove(): number {
  return lastMoveAt
}

// ---------------------------------------------------------------- input level (mic)

let micAnalyser: AnalyserNode | null = null
let micCtx: AudioContext | null = null
let micAsked = false
let micBuf: Float32Array<ArrayBuffer> | null = null
let micLevel = 0

/** the device's own input (B11, shift + input): once it is engaged, the element lfo's mic source reads the
 *  selected input (mic / line, radio, out-to-in) instead of asking for the microphone itself [M p.30] */
let external: (() => number | null) | null = null

export function setExternalLevel(f: (() => number | null) | null): void {
  external = f
}

/** ask for the microphone once (an element lfo picked mic / sum); silently 0 when refused */
export function listenMic(ctx: AudioContext | null): void {
  if (external && external() !== null) return
  if (micAsked || !ctx || typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) return
  micAsked = true
  void navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
    .then((stream) => {
      if (ctx.state === 'closed') return
      const src = ctx.createMediaStreamSource(stream)
      const an = ctx.createAnalyser()
      an.fftSize = 512
      src.connect(an)
      micAnalyser = an
      micCtx = ctx
      micBuf = new Float32Array(an.fftSize)
    })
    .catch(() => undefined)
}

/** 0..1 input level (rms in db, fast attack, slow release) */
export function micInput(): number {
  const ext = external?.()
  if (ext !== null && ext !== undefined) return ext
  if (!micAnalyser || !micBuf || micCtx?.state === 'closed') return 0
  micAnalyser.getFloatTimeDomainData(micBuf)
  let s = 0
  for (let i = 0; i < micBuf.length; i++) s += micBuf[i] * micBuf[i]
  const rms = Math.sqrt(s / micBuf.length)
  const v = clamp((20 * Math.log10(Math.max(1e-5, rms)) + 54) / 48, 0, 1)
  micLevel = v > micLevel ? micLevel + (v - micLevel) * 0.6 : micLevel * 0.9 + v * 0.1
  return micLevel
}
