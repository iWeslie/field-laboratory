// keyboard detune on the device (parity B17, manual p.58): com → sys → keyboard → DETUNE CENTS / NOTES (io/pure.ts
// settings, persisted) reach the preview engine, which detunes the notes the device plays (audio/keytune.ts).
import { setKeyDetuneSource } from '../audio/keytune'
import { io } from './io/store'

export function wireKeyDetune(): void {
  setKeyDetuneSource(() => {
    const s = io().sys
    return { cents: s.detuneCents, notes: s.detuneNotes }
  })
}
