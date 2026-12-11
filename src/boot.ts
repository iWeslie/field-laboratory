// one-time wiring: transport sinks, device bridge, midi auto-reconnect, global shortcuts.
import { audio } from './audio/engine'
import { transport } from './audio/transport'
import { midi } from './midi/midi'
import { startDeviceBridge } from './device/state'
import { setPlayGuard, wireDevice } from './device/dispatch'
import { installKeyboard } from './device/input'
import type { PerformanceScript } from './core/types'
import { useApp, useStorageHealth } from './state/store'
import { stopAll, triggerMacro } from './perform/live'
import { MACROS } from './perform/macros'
import { sessionRunning, useTapeSession } from './perform/session'
import { toast } from './ui/components/Toast'

let booted = false

function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
}

// the last script a tape-session run (record pass / tape playback) loaded into the transport.
// session.ts loads it, then flips its step while `run` is set: catch it there.
let sessionScript: PerformanceScript | null = null

function loadedScript(): PerformanceScript | null {
  try {
    return transport.script
  } catch {
    return null
  }
}

/** a tape-session run owns the transport, or its script is still loaded after it ended.
 *  turns false once anything else (playSong, a show) loads the transport. */
function sessionHoldsTransport(): boolean {
  try {
    if (sessionRunning()) return true
  } catch {
    return false
  }
  return sessionScript !== null && loadedScript() === sessionScript
}

export function boot(): void {
  if (booted) return
  booted = true

  startDeviceBridge()
  transport.addSink(audio.sink)
  transport.addSink(midi.sink)
  // the playable device: gestures → device behaviour (B1/B2). the keyboard listener goes in before any page's
  // shortcuts, so the device's keys are heard first while it has the keyboard
  wireDevice()
  setPlayGuard(() => !transport.playing && sessionHoldsTransport())
  installKeyboard()

  // keep the preview synth in sync with the settings toggle
  audio.setEnabled(useApp.getState().settings.previewAudio)
  useApp.subscribe((s, prev) => {
    if (s.settings.previewAudio !== prev.settings.previewAudio) audio.setEnabled(s.settings.previewAudio)
  })

  // remember which script the tape session put on the transport (see sessionHoldsTransport)
  useTapeSession.subscribe(() => {
    if (!sessionRunning()) return
    const sc = loadedScript()
    if (sc) sessionScript = sc
  })

  // the library outgrew localStorage: say so once, every change after this is lost on reload
  useStorageHealth.subscribe((h, prev) => {
    if (h.status === 'full' && prev.status !== 'full') {
      toast('library storage is full. new changes are not being saved. export a backup.', 'error')
    }
  })

  // reconnect silently if the browser already granted midi permission
  if (midi.supported) {
    void midi.init({ prompt: false })
  } else {
    useApp.getState().setMidi({ status: 'unsupported' })
  }

  window.addEventListener('keydown', (e) => {
    if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return
    if (e.key === 'Escape') {
      stopAll()
      return
    }
    if (e.code === 'Space') {
      if (!transport.song) return
      e.preventDefault()
      // held space: one toggle, not a start/stop burst to the device
      if (e.repeat) return
      // a finished tape pass / playback is still loaded: resuming it would restart the field's tape
      // under the preview + a live part. "play it again" in the session does that on purpose.
      if (!transport.playing && sessionHoldsTransport()) return
      void transport.toggle()
      return
    }
    const macro = MACROS.find((m) => m.key === e.key)
    if (macro && transport.playing) {
      e.preventDefault()
      // held key: fire once (MacroPad flashes once too)
      if (e.repeat) return
      triggerMacro(macro.id)
    }
  })

  window.addEventListener('beforeunload', () => {
    try {
      midi.panic()
    } catch {
      /* ignore */
    }
  })
}
