// what the input / output / com layer keeps (parity B11): the system settings (persisted, like the field keeps its
// settings), the input screen's settings, the ctrl page, and which of our screens is up (not persisted).
import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { InputSourceId } from '../../audio/inputbus'
import { SYS_DEFAULTS, type SysSettings } from './pure'

export type IoScreen =
  'input' | 'output' | 'com' | 'sys' | 'ctrl' | 'list' | 'mtp' | 'sample' | 'help' | 'guide' | 'tapes'

export interface InputState {
  source: InputSourceId
  mono: boolean
  mhz: number
  /** recording threshold 0..1 (gray): sampling starts once the input passes it */
  threshold: number
  gainDb: number
  /** tap input: the input sounds through the current track (and can be recorded to tape) */
  on: boolean
}

export interface CtrlState {
  channel: number
  absolute: boolean
  octave: number
}

export interface IoPersisted {
  sys: SysSettings
  input: Omit<InputState, 'on'>
  ctrl: CtrlState
}

export interface IoState extends IoPersisted {
  screen: IoScreen | null
  /** the screen under a help overlay / the sample screen (to go back to) */
  under: IoScreen | null
  /** sys page: setting row (blue), parameter row (ochre) */
  sysRow: number
  paramRow: number
  /** list page */
  listRow: number
  listParam: number
  /** guide: section (T1–T4), page (blue) */
  guideSection: number
  guidePage: number
  /** the input was switched on (tap input) */
  inputOn: boolean
  /** com: advertise ble midi (blue tap), usb charging (orange tap) — drawn only */
  advertise: boolean
  charging: boolean
  /** hold help: the battery shows */
  battery: boolean
  /** input screen moments (ms): the last fm scan */
  scanAt: number
}

export const INPUT_DEFAULTS: Omit<InputState, 'on'> = {
  source: 'line',
  mono: false,
  mhz: 96.25,
  threshold: 0.1,
  gainDb: 0,
}
export const CTRL_DEFAULTS: CtrlState = { channel: 1, absolute: false, octave: 0 }

function storage() {
  return createJSONStorage<IoPersisted>(() => {
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage?.setItem === 'function') return localStorage
    } catch {
      /* blocked */
    }
    const none: StateStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} }
    return none
  })
}

export const useIo = create<IoState>()(
  persist(
    (): IoState => ({
      sys: { ...SYS_DEFAULTS },
      input: { ...INPUT_DEFAULTS },
      ctrl: { ...CTRL_DEFAULTS },
      screen: null,
      under: null,
      sysRow: 0,
      paramRow: 0,
      listRow: 0,
      listParam: 0,
      guideSection: 0,
      guidePage: 0,
      inputOn: false,
      advertise: false,
      charging: true,
      battery: false,
      scanAt: -1e9,
    }),
    {
      name: 'field-lab-io',
      version: 1,
      storage: storage(),
      partialize: (s): IoPersisted => ({ sys: s.sys, input: s.input, ctrl: s.ctrl }),
      merge: (stored, current) => {
        const p = (stored ?? {}) as Partial<IoPersisted>
        return {
          ...current,
          sys: { ...current.sys, ...(p.sys ?? {}) },
          input: { ...current.input, ...(p.input ?? {}) },
          ctrl: { ...current.ctrl, ...(p.ctrl ?? {}) },
        }
      },
    },
  ),
)

export const io = (): IoState => useIo.getState()

export function setScreen(screen: IoScreen | null): void {
  if (io().screen !== screen) useIo.setState({ screen })
}

export function patchSys(p: Partial<SysSettings>): void {
  useIo.setState({ sys: { ...io().sys, ...p } })
}

export function patchInput(p: Partial<IoPersisted['input']>): void {
  useIo.setState({ input: { ...io().input, ...p } })
}

export function patchCtrl(p: Partial<CtrlState>): void {
  useIo.setState({ ctrl: { ...io().ctrl, ...p } })
}
