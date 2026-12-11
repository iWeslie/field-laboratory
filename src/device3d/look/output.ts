// final pass: exposure, a toe-free neutral tone curve, srgb encoding and a little dither.
// three's NeutralToneMapping subtracts a 0.04 toe offset that darkens and over-saturates mid tones (te's lacquered
// caps came out ~15 levels too dark); te's renders read as straight albedo × light up to the highlights, so this is
// khronos pbr neutral's highlight compression without the toe.
import * as THREE from 'three'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'

const START = 0.8
/** the tone curve is the identity up to this linear value (the display is kept under it) */
export const TONE_LINEAR_MAX = START
const DESAT = 0.15

const ToneShader = {
  name: 'Op1ToneShader',
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    exposure: { value: 1 },
    dither: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float exposure;
    uniform float dither;
    varying vec2 vUv;
    vec3 tone(vec3 c) {
      c *= exposure;
      float peak = max(c.r, max(c.g, c.b));
      if (peak <= ${START.toFixed(3)}) return c;
      const float d = 1.0 - ${START.toFixed(3)};
      float newPeak = 1.0 - d * d / (peak + d - ${START.toFixed(3)});
      c *= newPeak / peak;
      float g = 1.0 - 1.0 / (${DESAT.toFixed(3)} * (peak - newPeak) + 1.0);
      return mix(c, vec3(newPeak), g);
    }
    vec3 oetf(vec3 c) {
      c = max(c, 0.0);
      return mix(c * 12.92, pow(c, vec3(0.41666)) * 1.055 - 0.055, step(0.0031308, c));
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec4 src = texture2D(tDiffuse, vUv);
      vec3 c = oetf(tone(src.rgb));
      c += (hash(gl_FragCoord.xy) - 0.5) * dither / 255.0;
      gl_FragColor = vec4(c, src.a);
    }`,
}

export function createTonePass(): ShaderPass {
  const p = new ShaderPass(ToneShader)
  p.material.toneMapped = false
  return p
}

/** inverse of the curve for one linear channel (exact for greys): a css background comes out as itself */
export function invTone(o: number, exposure: number): number {
  const d = 1 - START
  const c = o <= START ? o : (d * d) / Math.max(1e-4, 1 - o) - d + START
  return c / exposure
}
