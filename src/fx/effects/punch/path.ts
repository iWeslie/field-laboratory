// tiny vector helpers for the hand-measured screen drawings (punch, nitro): smooth curves through points placed by
// hand off the guide's 320×160 grid. a path is a list of runs; inside a run the curve is smooth (catmull-rom →
// cubic béziers), between runs it turns a corner. every run starts where the previous one ended.

export type Pt = readonly [number, number]

/** append one smooth run through pts (the first point is assumed to be the current pen position unless move) */
function run(p: Path2D, pts: readonly Pt[], move: boolean, tension: number): void {
  const n = pts.length
  if (move) p.moveTo(pts[0][0], pts[0][1])
  if (n === 2) {
    p.lineTo(pts[1][0], pts[1][1])
    return
  }
  const k = tension / 6
  for (let i = 0; i < n - 1; i++) {
    const a = pts[Math.max(0, i - 1)]
    const b = pts[i]
    const c = pts[i + 1]
    const d = pts[Math.min(n - 1, i + 2)]
    p.bezierCurveTo(
      b[0] + (c[0] - a[0]) * k,
      b[1] + (c[1] - a[1]) * k,
      c[0] - (d[0] - b[0]) * k,
      c[1] - (d[1] - b[1]) * k,
      c[0],
      c[1],
    )
  }
}

/** a path of smooth runs joined at corners; closed → closePath() at the end */
export function curve(runs: readonly (readonly Pt[])[], closed = false, tension = 1): Path2D {
  const p = new Path2D()
  runs.forEach((r, i) => run(p, r, i === 0, tension))
  if (closed) p.closePath()
  return p
}

/** several separate smooth strokes in one Path2D (each its own subpath) */
export function strokes(list: readonly (readonly Pt[])[], tension = 1): Path2D {
  const p = new Path2D()
  for (const r of list) run(p, r, true, tension)
  return p
}

/** a straight polyline / polygon */
export function poly(pts: readonly Pt[], closed = false): Path2D {
  const p = new Path2D()
  pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])))
  if (closed) p.closePath()
  return p
}

/** build-once cache for Path2D objects (Path2D needs a dom, so build lazily on first draw) */
export function lazy<T>(make: () => T): () => T {
  let v: T | undefined
  return () => (v ??= make())
}
