// dev bench for src/device3d/model: neutral stand-in materials, a soft key light from the frame's upper-left,
// room environment. views (?view=): top (te store shot, ~orthographic), front, side, bottom, studio, angled,
// low, detail. ?press=1 presses a few keys / turns knobs; ?bg=#hex; ?shadow=0; ?wire=1.
import '@fontsource-variable/inter-tight/wght.css'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { buildOP1Model, DECK_Y, KNOB_TOP } from '../src/device3d/model'

const q = new URLSearchParams(location.search)
const view = q.get('view') ?? 'top'
const canvas = document.getElementById('c') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
renderer.setPixelRatio(Math.min(2, Number(q.get('dpr') ?? window.devicePixelRatio)))
renderer.setSize(window.innerWidth, window.innerHeight, false)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = Number(q.get('exp') ?? 0.9)
renderer.shadowMap.enabled = q.get('shadow') !== '0'
renderer.shadowMap.type = q.get('vsm') === '0' ? THREE.PCFSoftShadowMap : THREE.VSMShadowMap

const scene = new THREE.Scene()
const dark = view === 'studio' || view === 'detail'
scene.background = new THREE.Color(q.get('bg') ?? (dark ? '#000000' : view === 'low' ? '#cacdce' : '#d9d9d9'))
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = dark ? 0.12 : 0.4

const model = buildOP1Model({ quality: q.get('q') === 'medium' ? 'medium' : 'high' })
scene.add(model.root)
if (q.get('wire') === '1')
  model.root.traverse((o) => {
    const m = o as THREE.Mesh
    if (m.isMesh) (m.material as THREE.MeshStandardMaterial).wireframe = true
  })

// a stand-in display so the screen's uv orientation can be checked: "3" top-left, red bar at the bottom
{
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 320
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, 640, 320)
  g.strokeStyle = '#e8e4dc'
  g.lineWidth = 4
  g.font = '300 64px "Inter Tight Variable", sans-serif'
  g.fillStyle = '#e8e4dc'
  g.fillText('3', 24, 72)
  for (const x of [190, 450]) {
    g.beginPath()
    g.arc(x, 130, 70, 0, Math.PI * 2)
    g.stroke()
    g.beginPath()
    g.arc(x, 130, 22, 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = '#ed230d'
  g.fillRect(40, 262, 330, 10)
  g.fillStyle = '#3471ab'
  g.fillRect(370, 262, 200, 10)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  ;(model.screen.material as THREE.MeshBasicMaterial).map = tex
  ;(model.screen.material as THREE.MeshBasicMaterial).color.set('#ffffff')
}

if (q.get('press') === '1') {
  for (const i of [0, 3, 7, 13]) model.keys[i].position.y = model.keys[i].userData.restY - model.keyTravel
  for (const id of ['synth', 'play', 't2'] as const) {
    const b = model.buttons.get(id)!
    b.position.y = b.userData.restY - model.buttonTravel
  }
  model.encoders.blue.knob.rotation.y = 1.2
  model.volume.rotation.y = -0.35
}

// key light: from the frame's upper-left (device back-left), ~50° up; shadows fall to the lower-right
const key = new THREE.DirectionalLight('#ffffff', dark ? 3.2 : 1.9)
const el = THREE.MathUtils.degToRad(view === 'studio' ? 32 : 50)
const az = THREE.MathUtils.degToRad(view === 'studio' ? 200 : 220)
key.position.set(Math.cos(az) * Math.cos(el), Math.sin(el), -Math.abs(Math.sin(az)) * Math.cos(el)).multiplyScalar(600)
if (view === 'studio') key.position.set(-420, 260, -180)
key.castShadow = true
key.shadow.mapSize.set(4096, 4096)
const sc = key.shadow.camera
sc.left = -170
sc.right = 170
sc.top = 110
sc.bottom = -110
sc.near = 200
sc.far = 1100
key.shadow.bias = -0.0002
key.shadow.normalBias = 0.05
key.shadow.radius = 10
key.shadow.blurSamples = 16
scene.add(key, key.target)
scene.add(new THREE.HemisphereLight('#ffffff', '#8a8a8a', dark ? 0.05 : 0.6))

// cameras: te's top / elevation shots are orthographic (12.12 px/mm on a 4096 frame; the side one 22.82)
let aspect = window.innerWidth / window.innerHeight
const persp = new THREE.PerspectiveCamera(20, aspect, 10, 30000)
const orthoCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 2000)
const isOrtho = ['top', 'front', 'side', 'bottom'].includes(view)
const cam: THREE.PerspectiveCamera | THREE.OrthographicCamera = isOrtho ? orthoCam : persp
const place = (fovV: number, target: THREE.Vector3, elDeg: number, azDeg: number, dist: number): void => {
  persp.fov = fovV
  const e = THREE.MathUtils.degToRad(elDeg)
  const a = THREE.MathUtils.degToRad(azDeg)
  persp.position.set(
    target.x + Math.sin(a) * Math.cos(e) * dist,
    target.y + Math.sin(e) * dist,
    target.z + Math.cos(a) * Math.cos(e) * dist,
  )
  persp.near = dist * 0.3
  persp.far = dist * 3
  persp.lookAt(target)
}
const off = q.get('off')?.split(',').map(Number)
const full = Number(q.get('vw') ?? 4096)
/** ortho frame: frameW mm across the (full) frame width, looking from dir at centre */
const ortho = (frameW: number, centre: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3): void => {
  const hw = frameW / 2
  orthoCam.left = -hw
  orthoCam.right = hw
  orthoCam.top = hw / aspect
  orthoCam.bottom = -hw / aspect
  orthoCam.up.copy(up)
  orthoCam.position.copy(centre).addScaledVector(dir, 500)
  orthoCam.near = 100
  orthoCam.far = 900
  orthoCam.lookAt(centre)
}
function frame(): void {
  aspect = off ? 1 : window.innerWidth / window.innerHeight
  persp.aspect = aspect
  const F = 288 / 0.852
  if (view === 'top') ortho(F, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1))
  else if (view === 'front')
    ortho(F, new THREE.Vector3(0, DECK_Y - 1.65, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))
  else if (view === 'side')
    ortho(4096 / 22.82, new THREE.Vector3(0, DECK_Y - 1.67, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0))
  else if (view === 'bottom')
    ortho(F, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1))
  else if (view === 'studio') place(21, new THREE.Vector3(0, 6, -4), 54, 17, 600)
  else if (view === 'detail') place(22, new THREE.Vector3(-55, 6, -6), 54, 17, 400)
  // te's light angled close-up: camera front-left, ~41° up, close
  else if (view === 'angled') place(22, new THREE.Vector3(-55, DECK_Y + 4, -18), 41, -26, 260)
  else if (view === 'low') place(18, new THREE.Vector3(55, DECK_Y + 8, -16), 9, 0, 300)
  else if (view === 'macro') place(20, model.centerOf({ kind: 'encoder', color: 'blue' }).setY(DECK_Y + 7), 30, -20, 90)
  if (off) cam.setViewOffset(full, full, off[0], off[1], window.innerWidth, window.innerHeight)
  cam.updateProjectionMatrix()
}
frame()

const hud = document.getElementById('hud')!
const render = (): void => {
  renderer.render(scene, cam)
  const i = renderer.info.render
  if (!hud.dataset.stats)
    hud.textContent = `${view} · ${window.innerWidth}×${window.innerHeight}@${renderer.getPixelRatio()} · ${i.calls} calls · ${(i.triangles / 1000).toFixed(0)}k tris · knob top ${KNOB_TOP} · w ${model.size.w} d ${model.size.d.toFixed(2)} h ${model.size.h}`
}
render()
model.ready.then(() => {
  render()
  // pick sanity: ray straight down through a few controls
  const ray = new THREE.Raycaster()
  const probes = [
    { kind: 'key', index: 5 },
    { kind: 'button', id: 'tape' },
    { kind: 'encoder', color: 'orange' },
    { kind: 'volume' },
  ] as const
  const res = probes.map((c) => {
    const p = model.centerOf(c)
    ray.set(p.clone().setY(200), new THREE.Vector3(0, -1, 0))
    const hit = ray.intersectObjects(model.pickables, false)[0]
    return JSON.stringify(hit ? model.controlOf(hit.object) : null)
  })
  console.log('picks', res.join(' '))
  if (q.get('stats') === '1') {
    const rows: [string, number][] = []
    const seen = new Map<THREE.BufferGeometry, number>()
    model.root.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      const t = (m.geometry.index ? m.geometry.index.count : m.geometry.getAttribute('position').count) / 3
      seen.set(m.geometry, (seen.get(m.geometry) ?? 0) + 1)
      rows.push([`${m.parent?.name}/${m.name}:${m.userData.mat}`, t])
    })
    const agg = new Map<string, number>()
    for (const [k, t] of rows) {
      const key = k
        .replace(/-\w+\//, '/')
        .replace(/key-\d+/, 'key')
        .replace(/button-\w+/, 'button')
        .replace(/encoder-\w+/, 'encoder')
      agg.set(key, (agg.get(key) ?? 0) + t)
    }
    const total = rows.reduce((a, r) => a + r[1], 0)
    hud.dataset.stats = '1'
    hud.style.whiteSpace = 'pre'
    hud.style.bottom = 'auto'
    hud.style.top = '6px'
    hud.textContent =
      `meshes ${rows.length} · tris ${total} · geoms ${seen.size}\n` +
      [...agg]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 24)
        .map(([k, t]) => `${String(t).padStart(7)}  ${k}`)
        .join('\n')
  }
  document.title = 'ready'
})
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false)
  frame()
  render()
})
