// dev-only: sample our product render at device points (mm from the left end X, from the back edge Y) and compare
// with te's top shot (values measured on hw-top-original.png, see docs/render-reference.md). square frame only.
export const TE_POINTS = [
  ['deck left rim', 2.2, 30, '#DDDDDC'],
  ['deck top-left', 20, 2.3, '#E1E1E1'],
  ['deck top centre', 144, 2.3, '#C8C8C8'],
  ['deck top-right', 270, 2.3, '#A0A0A1'],
  ['strip top', 280, 20, '#9D9D9D'],
  ['strip mid', 276, 60, '#989999'],
  ['strip bottom', 280, 96, '#919191'],
  ['deck bottom right', 250, 101, '#959595'],
  ['deck bottom left', 30, 101, '#C0C0C0'],
  ['plinth C2R3 UL', 21.59, 37.33, '#E3DFDD'],
  ['plinth C2R3 LR', 34.39, 50.13, '#DFDBD9'],
  ['plinth C15R3 UL', 225.17, 37.33, '#D0CBCA'],
  ['dome C1R4 top', 9.53, 62.19, '#E1DDDB'],
  ['dome C1R4 crescent', 8.43, 55.49, '#F4F1EF'],
  ['dome C1R4 LR flank', 16.73, 63.79, '#948C8A'],
  ['pill top', 90.63, 88.88, '#D6D2D1'],
  ['black disc', 67.14, 59.3, '#19191A'],
  ['cap blue', 146.44, 21.24, '#14182D'],
  ['cap blue sheen', 143.24, 18.04, '#2A3046'],
  ['cap ochre', 177.76, 21.24, '#9A714A'],
  ['cap gray', 209.08, 21.24, '#7A7877'],
  ['cap orange', 240.4, 21.24, '#D4491F'],
  ['shaft annulus', 141.04, 20.24, '#E3DFDD'],
  ['knob shadow 7.4', 150.67, 25.47, '#6D605D'],
  ['knob shadow 10.7', 153.01, 27.81, '#837B79'],
  ['knob shadow 13.2', 154.77, 29.57, '#A49E9C'],
  ['enc block plinth', 134.44, 31.24, '#D9D5D3'],
  ['glass UL', 68.6, 6.4, '#363739'],
  ['glass LR', 128.2, 34.5, '#050608'],
  ['speaker hole', 20.16, 20.24, '#181D22'],
  ['speaker plate', 5.73, 5.81, '#E8E5E3'],
  ['gap', 82.8, 43.73, '#0D1217'],
]

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')

/** render once and read the samples back (same task, so the drawing buffer is intact) */
export function probe(stage, cssW, cssH, dpr, r = 1, frames) {
  // render to convergence (still-frame refinement), then read back in the same task
  const n = frames ?? (stage.refinement ? stage.refinement.target + 1 : 1)
  for (let i = 0; i < n; i++) stage.render()
  const gl = stage.renderer.getContext()
  const s = cssW / 4096
  const rows = []
  for (const [name, X, Y, te] of TE_POINTS) {
    const px = (303 + 12.12 * X) * s * dpr
    const py = (1423 + 12.12 * Y) * s * dpr
    const n = 2 * r + 1
    const buf = new Uint8Array(n * n * 4)
    gl.readPixels(Math.round(px) - r, Math.round(cssH * dpr - py) - r, n, n, gl.RGBA, gl.UNSIGNED_BYTE, buf)
    let R = 0,
      G = 0,
      B = 0
    for (let i = 0; i < n * n; i++) {
      R += buf[i * 4]
      G += buf[i * 4 + 1]
      B += buf[i * 4 + 2]
    }
    R /= n * n
    G /= n * n
    B /= n * n
    const t = [1, 3, 5].map((i) => parseInt(te.slice(i, i + 2), 16))
    const dl = lum(R, G, B) - lum(...t)
    rows.push(
      `${name.padEnd(20)} te ${te} ${lum(...t)
        .toFixed(0)
        .padStart(
          3,
        )}  ours ${hex(R, G, B)} ${lum(R, G, B).toFixed(0).padStart(3)}  ${dl >= 0 ? '+' : ''}${dl.toFixed(0)}`,
    )
  }
  return rows.join('\n')
}
