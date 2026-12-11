// the look: renderer + stage (lights, environment, shadows, post, camera presets) and pbr materials per slot.
// see ../types.ts for the contract and docs/render-reference.md for the numbers.
export { createStage, type LookStage } from './stage'
export { createLook, type LookExtras } from './materials'
export { PRESETS, type PresetSpec } from './presets'
