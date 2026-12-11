// public api of the composition engine. pure + deterministic: same options + seed => same song.
export { STYLES, getStyle } from './styles'
export { generateSong, mutateSong, regenerateTrack, variantTitle } from './generator'
export { SCALES, SCALE_NAMES, SCALE_IDS, NOTE_NAMES, FLAT_NAMES, noteName, pcName, keyName, usesFlats } from './theory'
export { Rng, randomSeed } from './rng'
export { drumPitch } from './drums'
export { swingPercent } from './format'
