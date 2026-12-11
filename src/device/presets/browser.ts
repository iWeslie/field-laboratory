// the field's browsers made playable (parity B5): shift + 1–8 the preset browser (blue = engine, ochre = preset
// [M p.9]), shift + T1 the engine browser (blue scrolls, T1 or a blue tap confirms, only the engine changes
// [M p.11]), shift + T3 the effect browser (T3 confirms [M p.23]), shift + T4 the lfo browser [M p.29]. one
// encoder detent = one row; the preset browser loads as it moves (so the keys play what is under the cursor) and
// 1–8 again / T1 / a blue tap close it. the drawing is screens/browser.ts (the manual's list grammar).
import type { ButtonId, EncoderColor, FxId, LfoId } from '../../core/types'
import { type BrowserSpec, type ListState, drawBrowser, follow } from '../screens/browser'
import * as M from '../model'
import { FX_IDS, LFO_IDS, engineList, isFolderId, listLabel, presetEntries, presetLefts, steps } from './pure'
import { editPreset, loadPreset, setEffect, setEngine, setLfo, syncSound } from './live'
import { deleteSnapshot, renameSnapshot, snapshotsFor } from './store'
import { K } from '../screens/kit'
import { listSamples } from '../../audio/samples'
import {
  PRESET_NAME_MAX,
  createFolder,
  deleteFolder,
  deleteUserPreset,
  foldersFor,
  liftPreset,
  pastePreset,
  presetClip,
  renameFolder,
  renameUserPreset,
  stepChar,
  userPresets,
} from './folders'

export type BrowserKind = 'preset' | 'engine' | 'fx' | 'lfo'

interface Open {
  kind: BrowserKind
  mode: M.SoundMode
  slot: number
  /** ids behind the left list */
  ids: string[]
  left: ListState
  right: ListState | null
  acc: Record<'blue' | 'green', { v: number }>
  /** the blended ghost frame of the last step */
  prev: { left: ListState; right: ListState | null } | null
  movedAt: number
  /** B15: naming a preset (ochre list) or a custom folder (blue list): letter cursor + the name so far */
  rename: { target: 'preset' | 'folder'; pos: number; name: string; was: string } | null
  /** B15: T4 pressed once (a second T4 within DELETE_MS deletes) */
  del: { target: 'preset' | 'folder'; at: number } | null
  /** B15: the gutter word and when it came up */
  flash: { text: string; ink: string; at: number } | null
  /** B15: the engine browser's sample list under SAMPLER ('' = our built-in sample) [FW 1.1.2] */
  samples: string[] | null
}

let cur: Open | null = null
const listeners = new Set<() => void>()
const GHOST_MS = 40
const DELETE_MS = 3000
const FLASH_MS = 1200

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const notify = (): void => {
  for (const f of listeners) f()
}

export function browserOpen(): BrowserKind | null {
  return cur?.kind ?? null
}

export function onBrowser(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

/** a test / harness view of the open browser */
export function browserState(): {
  kind: BrowserKind
  mode: M.SoundMode
  slot: number
  left: string
  right: string | null
  lefts: string[]
  rights: string[]
  rename: { target: 'preset' | 'folder'; pos: number; name: string } | null
  armed: boolean
  flash: string | null
} | null {
  if (!cur) return null
  return {
    kind: cur.kind,
    mode: cur.mode,
    slot: cur.slot,
    left: cur.ids[cur.left.sel] ?? '',
    right: cur.right ? (cur.right.items[cur.right.sel] ?? null) : null,
    lefts: [...cur.ids],
    rights: cur.right ? [...cur.right.items] : [],
    rename: cur.rename ? { target: cur.rename.target, pos: cur.rename.pos, name: cur.rename.name } : null,
    armed: !!cur.del,
    flash: cur.flash?.text ?? null,
  }
}

/** the right-hand entries for a left id: factory presets / kits, the snapshots, a user folder's presets (B15) */
function entriesFor(mode: M.SoundMode, id: string) {
  return presetEntries(mode, id, snapshotsFor(mode), userPresets(mode, id) ?? [])
}

function rightFor(mode: M.SoundMode, id: string): ListState {
  const items = entriesFor(mode, id).map((e) => e.name.toUpperCase())
  return { items, sel: 0, off: 0, pinTop: true }
}

/** a left id's label: a custom folder's name, else the engine / folder capitals */
function leftLabel(mode: M.SoundMode, id: string): string {
  if (isFolderId(id)) return (foldersFor(mode).find((f) => `folder:${f.id}` === id)?.name ?? 'USER').toUpperCase()
  return listLabel(id)
}

function presetLeftIds(mode: M.SoundMode): string[] {
  return presetLefts(mode, foldersFor(mode))
}

/** the engine browser's ochre list under SAMPLER: our built-in sample, then the user samples [FW 1.1.2] */
function sampleIds(): string[] {
  return ['', ...listSamples().map((s) => s.id)]
}

function samplesRight(ids: string[], current: string | undefined): ListState {
  const names = new Map(listSamples().map((s) => [s.id, s.name.toUpperCase()]))
  const items = ids.map((id) => (id ? (names.get(id) ?? 'SAMPLE') : 'BUILT-IN'))
  const at = current ? ids.indexOf(current) : 0
  return { items, sel: Math.max(0, at), off: 0, pinTop: true }
}

function engineIndex(ids: string[], engine: string | null): number {
  const i = engine ? ids.indexOf(engine) : -1
  return i >= 0 ? i : 0
}

/** open a browser for the mode's sound (slot: the preset browser's slot, else the current one) */
export function openBrowser(kind: BrowserKind, mode: M.SoundMode, slot?: number): void {
  const m = M.useDeviceModel.getState()[mode]
  const s = slot ?? m.slot
  const p = m.presets[s] ?? M.defaultPreset()
  let ids: string[]
  let sel = 0
  let right: ListState | null = null
  switch (kind) {
    case 'preset': {
      ids = presetLeftIds(mode)
      sel = engineIndex(ids, p.engine)
      right = rightFor(mode, ids[sel])
      const at = p.name ? right.items.indexOf(p.name.toUpperCase()) : -1
      if (at >= 0) right.sel = at
      // a snapshot loaded from the folder: show it there
      if (p.name && at < 0 && snapshotsFor(mode).some((x) => x.name === p.name)) {
        sel = ids.indexOf('snapshot')
        right = rightFor(mode, 'snapshot')
        right.sel = Math.max(0, right.items.indexOf(p.name.toUpperCase()))
      }
      break
    }
    case 'engine':
      ids = engineList(mode)
      sel = engineIndex(ids, p.engine)
      // B15: the sampler's sample list [FW 1.1.2]
      if (mode === 'synth' && ids[sel] === 'sampler')
        right = samplesRight(sampleIds(), p.engine === 'sampler' ? p.sample : undefined)
      break
    case 'fx':
      ids = [...FX_IDS]
      sel = Math.max(0, p.fx ? ids.indexOf(p.fx) : 0)
      break
    default:
      ids = [...LFO_IDS]
      sel = Math.max(0, p.lfo ? ids.indexOf(p.lfo) : 0)
  }
  const left: ListState = { items: ids.map((id) => leftLabel(mode, id)), sel, off: 0 }
  follow(left)
  if (right) follow(right)
  const samples = kind === 'engine' && right ? sampleIds() : null
  cur = {
    kind,
    mode,
    slot: s,
    ids,
    left,
    right,
    acc: { blue: { v: 0 }, green: { v: 0 } },
    prev: null,
    movedAt: -1e9,
    rename: null,
    del: null,
    flash: null,
    samples,
  }
  notify()
}

export function closeBrowser(): void {
  if (!cur) return
  cur = null
  notify()
}

function remember(o: Open): void {
  o.prev = { left: { ...o.left }, right: o.right ? { ...o.right } : null }
  o.movedAt = now()
}

/** the preset under the cursors goes into the slot (the field loads as you browse) */
function loadUnderCursor(o: Open): void {
  const id = o.ids[o.left.sel]
  const e = entriesFor(o.mode, id)[o.right?.sel ?? 0]
  if (e) loadPreset(o.mode, o.slot, e.preset())
}

/** B15: the engine browser's ochre list picks the sampler's sample, heard at once (the sampler engine with it) */
function loadSampleUnderCursor(o: Open): void {
  if (!o.samples || !o.right) return
  const id = o.samples[o.right.sel] ?? ''
  editPreset(o.mode, () => ({ engine: 'sampler', sample: id || undefined, name: undefined }))
  syncSound(o.mode)
}

/** an encoder turn while a browser is up (blue: the left list, ochre: the preset list) */
export function browserTurn(color: EncoderColor, delta: number): boolean {
  const o = cur
  if (!o) return false
  if (o.rename) return renameTurn(o, color, delta)
  if (color !== 'blue' && !(color === 'green' && o.right)) return true
  const n = steps(o.acc[color], delta)
  if (!n) return true
  o.del = null
  if (color === 'blue') {
    const sel = Math.max(0, Math.min(o.left.items.length - 1, o.left.sel + n))
    if (sel === o.left.sel) return true
    remember(o)
    o.left.sel = sel
    follow(o.left)
    if (o.kind === 'preset') {
      o.right = rightFor(o.mode, o.ids[sel])
      follow(o.right)
      loadUnderCursor(o)
    } else if (o.kind === 'engine' && o.mode === 'synth') {
      // B15: SAMPLER shows its sample list on the right
      const p = M.currentPreset(o.mode)
      o.samples = o.ids[sel] === 'sampler' ? sampleIds() : null
      o.right = o.samples ? samplesRight(o.samples, p.engine === 'sampler' ? p.sample : undefined) : null
      if (o.right) follow(o.right)
    }
  } else if (o.right) {
    const sel = Math.max(0, Math.min(o.right.items.length - 1, o.right.sel + n))
    if (sel === o.right.sel) return true
    remember(o)
    o.right.sel = sel
    follow(o.right)
    if (o.kind === 'engine') loadSampleUnderCursor(o)
    else loadUnderCursor(o)
  }
  notify()
  return true
}

/** confirm: what the cursor shows becomes the sound's engine / effect / lfo (the preset is already loaded) */
export function confirmBrowser(): void {
  const o = cur
  if (!o) return
  if (o.rename) commitRename(o)
  const id = o.ids[o.left.sel]
  if (o.kind === 'engine' && id) setEngine(o.mode, id)
  else if (o.kind === 'fx' && id) setEffect(o.mode, id as FxId)
  else if (o.kind === 'lfo' && id) setLfo(o.mode, id as LfoId)
  closeBrowser()
}

const CONFIRM: Record<BrowserKind, ButtonId> = { preset: 't1', engine: 't1', fx: 't3', lfo: 't4' }
const SOUND_KEYS: ButtonId[] = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8']

/** a button press while a browser is up: true when the browser took it (confirm); anything else closes it and
 *  goes on to do what it does */
export function browserPress(id: ButtonId, shift: boolean): boolean {
  const o = cur
  if (!o || id === 'shift') return false
  if (o.kind === 'preset' && managePress(o, id, shift)) return true
  if (!shift && (id === CONFIRM[o.kind] || (o.kind === 'preset' && id === SOUND_KEYS[o.slot]))) {
    confirmBrowser()
    return true
  }
  closeBrowser()
  return false
}

/** a blue tap confirms [M p.11] */
export function browserTap(color: EncoderColor): boolean {
  const o = cur
  if (!o) return false
  // B15: a tap while naming finishes the name (the browser stays)
  if (o.rename) {
    commitRename(o)
    notify()
    return true
  }
  if (color === 'blue') confirmBrowser()
  return true
}

/** draw the open browser (false: none is up) */
export function drawLiveBrowser(ctx: CanvasRenderingContext2D, t = now()): boolean {
  const o = cur
  if (!o) return false
  const icon: BrowserSpec['icon'] = o.kind === 'fx' ? 'fx' : o.kind === 'lfo' ? 'lfo' : o.mode
  const spec: BrowserSpec = { icon, slot: o.kind === 'preset' || o.kind === 'engine' ? o.slot + 1 : 0, ...marks(o, t) }
  if (o.prev && t - o.movedAt < GHOST_MS) {
    ctx.globalAlpha = 0.4
    drawBrowser(ctx, { ...spec, left: o.prev.left, right: o.prev.right })
    ctx.globalAlpha = 1
  }
  drawBrowser(ctx, spec)
  return true
}

// ---------------------------------------------------------------- B15: user folders, copy / paste, naming, delete
//
// in the preset browser [M p.10]: shift + T1 = a new user folder · lift = copy the preset under the cursor (any
// folder) · drop = paste it into the user folder under the cursor · T2 = name the preset (user folders and
// snapshots) · T3 = name the custom folder · T4 twice = delete the preset (user folders, snapshots [FW 1.2.5]),
// or the custom folder once it is empty. naming: blue moves the letter cursor, ochre turns the letter wheel, the
// same T / any tap / T1 finishes it (inferred: the manual names T1–T4 and the encoders, not which does what).

const writable = (id: string): boolean => id === 'user' || id === 'snapshot' || isFolderId(id)

function flash(o: Open, text: string, ink: string = K.ochre): void {
  o.flash = { text, ink, at: now() }
}

/** rebuild both lists after a change, keeping the cursors on `leftId` / `rightIndex` */
function refresh(o: Open, leftId: string, rightIndex: number): void {
  o.ids = presetLeftIds(o.mode)
  o.left = { items: o.ids.map((id) => leftLabel(o.mode, id)), sel: Math.max(0, o.ids.indexOf(leftId)), off: o.left.off }
  follow(o.left)
  o.right = rightFor(o.mode, o.ids[o.left.sel])
  o.right.sel = Math.max(0, Math.min(o.right.items.length - 1, rightIndex))
  follow(o.right)
}

function underCursor(o: Open): { left: string; index: number; name: string; preset: M.SoundPreset } | null {
  const left = o.ids[o.left.sel]
  const index = o.right?.sel ?? 0
  const e = entriesFor(o.mode, left)[index]
  return e ? { left, index, name: e.name, preset: e.preset() } : null
}

/** the gestures the preset browser takes for managing (true = taken) */
function managePress(o: Open, id: ButtonId, shift: boolean): boolean {
  if (o.rename) {
    const done = commitRename(o)
    notify()
    // the T keys only finish the name; anything else finishes it and goes on
    if (id === 't1' || id === 't2' || id === 't3' || id === 't4') return true
    void done
  }
  const left = o.ids[o.left.sel]
  if (shift && id === 't1') {
    const made = createFolder(o.mode)
    if (made) {
      refresh(o, made, 0)
      flash(o, 'NEW')
    } else flash(o, 'FULL', K.red)
    notify()
    return true
  }
  if (shift) return false
  if (id !== 't4') o.del = null
  switch (id) {
    case 'lift': {
      const u = underCursor(o)
      if (u) {
        liftPreset({ name: u.name, preset: u.preset })
        flash(o, 'COPY')
      } else flash(o, 'EMPTY', K.gray)
      notify()
      return true
    }
    case 'drop': {
      const clip = presetClip()
      if (!clip) flash(o, 'NO COPY', K.gray)
      else {
        const at = pastePreset(o.mode, left, clip)
        if (at < 0) flash(o, 'USER ONLY', K.red)
        else {
          refresh(o, left, at)
          flash(o, 'PASTE')
        }
      }
      notify()
      return true
    }
    case 't2': {
      const u = underCursor(o)
      if (!u || !writable(left)) flash(o, u ? 'LOCKED' : 'EMPTY', K.gray)
      else o.rename = { target: 'preset', pos: 0, name: u.name.toUpperCase().slice(0, PRESET_NAME_MAX), was: u.name }
      notify()
      return true
    }
    case 't3': {
      if (!isFolderId(left)) flash(o, 'LOCKED', K.gray)
      else {
        const name = leftLabel(o.mode, left)
        o.rename = { target: 'folder', pos: 0, name, was: name }
      }
      notify()
      return true
    }
    case 't4':
      deletePress(o, left)
      notify()
      return true
    default:
      return false
  }
}

function deletePress(o: Open, left: string): void {
  const hasPreset = writable(left) && left !== '' && (o.right?.items.length ?? 0) > 0
  const target: 'preset' | 'folder' | null = hasPreset ? 'preset' : isFolderId(left) ? 'folder' : null
  if (!target) {
    flash(o, writable(left) ? 'EMPTY' : 'LOCKED', K.gray)
    return
  }
  if (!o.del || o.del.target !== target || now() - o.del.at > DELETE_MS) {
    o.del = { target, at: now() }
    flash(o, 'DELETE?', K.red)
    return
  }
  o.del = null
  if (target === 'preset') {
    const index = o.right?.sel ?? 0
    const ok = left === 'snapshot' ? deleteSnapshot(o.mode, index) : deleteUserPreset(o.mode, left, index)
    refresh(o, left, index)
    flash(o, ok ? 'DELETED' : 'LOCKED', ok ? K.red : K.gray)
    return
  }
  const r = deleteFolder(o.mode, left)
  if (r === 'deleted') {
    // the cursor stays where the folder was
    const at = Math.min(o.left.sel, presetLeftIds(o.mode).length - 1)
    refresh(o, presetLeftIds(o.mode)[at], 0)
    flash(o, 'DELETED', K.red)
  } else flash(o, 'NOT EMPTY', K.red)
}

const nameAcc: Record<'blue' | 'green', { v: number }> = { blue: { v: 0 }, green: { v: 0 } }

/** naming: blue = the letter cursor, ochre = the letter */
function renameTurn(o: Open, color: EncoderColor, delta: number): boolean {
  const r = o.rename
  if (!r || (color !== 'blue' && color !== 'green')) return true
  const n = steps(nameAcc[color], delta)
  if (!n) return true
  if (color === 'blue') r.pos = Math.max(0, Math.min(Math.min(PRESET_NAME_MAX - 1, r.name.length), r.pos + n))
  else r.name = stepChar(r.name, r.pos, n)
  notify()
  return true
}

/** write the name; false when it was empty (the old name stays) */
function commitRename(o: Open): boolean {
  const r = o.rename
  o.rename = null
  if (!r) return false
  const left = o.ids[o.left.sel]
  const name = r.name.trim()
  if (!name || name === r.was) return !!name
  if (r.target === 'folder') {
    renameFolder(o.mode, left, name)
    refresh(o, left, o.right?.sel ?? 0)
    return true
  }
  const index = o.right?.sel ?? 0
  const next = left === 'snapshot' ? renameSnapshot(o.mode, index, name) : renameUserPreset(o.mode, left, index, name)
  if (!next) {
    flash(o, 'TAKEN', K.red)
    return false
  }
  // the slot that holds this preset keeps showing it under its new name
  const slotPreset = M.useDeviceModel.getState()[o.mode].presets[o.slot]
  if (slotPreset?.name && slotPreset.name.toUpperCase() === r.was.toUpperCase())
    M.updatePreset(o.mode, o.slot, () => ({ name: next }))
  refresh(o, left, index)
  return true
}

/** the drawing's marks: the naming row (its name so far, the blinking letter), the armed row, the gutter word */
function marks(o: Open, t: number): Pick<BrowserSpec, 'leftMark' | 'rightMark' | 'note' | 'left' | 'right'> {
  const blink = Math.floor(t / 300) % 2 === 0
  let left = o.left
  let right = o.right
  let leftMark: BrowserSpec['leftMark']
  let rightMark: BrowserSpec['rightMark']
  if (o.rename?.target === 'preset' && right) {
    right = { ...right, items: right.items.map((s, i) => (i === right!.sel ? o.rename!.name : s)) }
    rightMark = { pos: o.rename.pos, blink }
  } else if (o.rename?.target === 'folder') {
    left = { ...left, items: left.items.map((s, i) => (i === left.sel ? o.rename!.name : s)) }
    leftMark = { pos: o.rename.pos, blink }
  }
  if (o.del && t - o.del.at <= DELETE_MS) {
    if (o.del.target === 'preset') rightMark = { ...rightMark, armed: true }
    else leftMark = { ...leftMark, armed: true }
  }
  let note: BrowserSpec['note'] = null
  if (o.rename) note = { text: 'NAME', ink: K.cream }
  else if (o.flash && t - o.flash.at < FLASH_MS) note = { text: o.flash.text, ink: o.flash.ink }
  return { left, right, leftMark, rightMark, note }
}
