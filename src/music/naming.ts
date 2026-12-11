// titles, descriptions and covers: lowercase, a little dry, te-ish.
import type { Chord, CoverSpec, PitchClass, ScaleId, StyleId } from '../core/types'
import { STEPS_PER_BAR } from './ctx'
import type { Rng } from './rng'
import { keyName, parseQualityName } from './theory'

interface Words {
  adj: string[]
  noun: string[]
  /** [preposition, place] — no place repeats one of the style's nouns */
  place: [prep: string, place: string][]
  /** '{noun}, {time}' */
  time: string[]
  /** small jp / zh accents, used rarely */
  accent: string[]
}

const WORDS: Record<StyleId, Words> = {
  lofi: {
    adj: [
      'dusty',
      'sleepy',
      'warm',
      'faded',
      'soft',
      'rainy',
      'quiet',
      'mellow',
      'hazy',
      'slow',
      'sunday',
      'borrowed',
      'cozy',
      'grainy',
      'lazy',
      'foggy',
    ],
    noun: [
      'kettle',
      'notebook',
      'cardigan',
      'window',
      'cassette',
      'afternoon',
      'houseplant',
      'radiator',
      'postcard',
      'teacup',
      'sweater',
      'streetlight',
      'umbrella',
      'bookshelf',
      'record player',
      'paper crane',
    ],
    place: [
      ['at', 'the laundromat'],
      ['on', 'the porch'],
      ['in', 'the library'],
      ['on', 'the 4th floor'],
      ['at', 'the bus stop'],
      ['in', 'the kitchen'],
      ['on', 'the fire escape'],
      ['at', 'the coffee shop'],
    ],
    time: ['6 am', '3:14 am', 'after rain', 'half past four', 'late', 'sunday', 'before work', '11:11 pm'],
    accent: ['雨', '午後'],
  },
  boombap: {
    adj: [
      'concrete',
      'crooked',
      'heavy',
      'basement',
      'late',
      'loose',
      'dusty',
      'rugged',
      'scratched',
      'slow',
      'cold',
      'boxed',
      'grimy',
      'smoky',
      'rusty',
      'vintage',
    ],
    noun: [
      'crate',
      'needle',
      'cypher',
      'sampler',
      'break',
      'chop',
      'sneaker',
      'boombox',
      'mixtape',
      'head nod',
      'subway',
      'payphone',
      'turntable',
      'rhyme book',
      'fire hydrant',
      'jazz record',
    ],
    place: [
      ['on', 'the stoop'],
      ['on', 'the block'],
      ['in', 'the basement'],
      ['at', 'the corner store'],
      ['under', 'the bridge'],
      ['at', 'the bodega'],
      ['on', 'the rooftop'],
      ['in', 'the park'],
    ],
    time: ['2 am', 'after school', 'friday', 'midnight', 'last call', '5 am', 'summer 94', 'block party'],
    accent: ['街', '地下'],
  },
  synthwave: {
    adj: [
      'neon',
      'chrome',
      'midnight',
      'electric',
      'violet',
      'endless',
      'analog',
      'burning',
      'laser',
      'pastel',
      'turbo',
      'vapor',
      'digital',
      'magenta',
      'infinite',
      'crystal',
    ],
    noun: [
      'highway',
      'skyline',
      'coupe',
      'horizon',
      'sunset',
      'hologram',
      'mainframe',
      'interceptor',
      'palm tree',
      'tail light',
      'grid',
      'mirage',
      'satellite',
      'windshield',
      'motorcycle',
      'heartbreak',
    ],
    place: [
      ['under', 'the overpass'],
      ['on', 'the coast road'],
      ['in', 'the arcade'],
      ['in', 'sector 9'],
      ['at', 'the drive-in'],
      ['past', 'the city limits'],
      ['through', 'the tunnel'],
      ['on', 'ocean drive'],
    ],
    time: ['1985', '2 am', 'last exit', '4:44 am', 'after hours', 'zero hour', '1988', 'end credits'],
    accent: ['夜行', '東京'],
  },
  house: {
    adj: [
      'deep',
      'humid',
      'velvet',
      'late',
      'golden',
      'slow',
      'soulful',
      'liquid',
      'silk',
      'rubber',
      'sunlit',
      'hazy',
      'warm',
      'balearic',
      'tender',
      'endless',
    ],
    noun: [
      'groove',
      'signal',
      'shoreline',
      'mirrorball',
      'sunrise',
      'bassline',
      'strobe',
      'heartbeat',
      'dubplate',
      'rhythm',
      'devotion',
      'motion',
      'garage',
      'piano',
      'spirit',
      'embrace',
    ],
    place: [
      ['on', 'the floor'],
      ['on', 'the roof'],
      ['at', 'the afterparty'],
      ['in', 'the warehouse'],
      ['at', 'the club'],
      ['in', 'the booth'],
      ['by', 'the speaker stack'],
      ['at', 'the beach bar'],
    ],
    time: ['6 am', 'sunday morning', 'last record', '4:30 am', 'closing time', 'peak time', 'first light', '7 am'],
    accent: ['朝', '夜明け'],
  },
  techno: {
    adj: [
      'steel',
      'grey',
      'iron',
      'cold',
      'concrete',
      'dark',
      'hollow',
      'static',
      'raw',
      'black',
      'sodium',
      'mechanical',
      'magnetic',
      'acid',
      'heavy',
      'brutal',
    ],
    noun: [
      'pressure',
      'machine',
      'circuit',
      'pulse',
      'transmission',
      'engine',
      'reactor',
      'frequency',
      'sequence',
      'turbine',
      'monolith',
      'furnace',
      'conveyor',
      'piston',
      'axis',
      'hammer',
    ],
    place: [
      ['in', 'the tunnel'],
      ['at', 'the plant'],
      ['in', 'hall b'],
      ['across', 'the district'],
      ['under', 'the bridge'],
      ['in', 'the bunker'],
      ['at', 'the depot'],
      ['in', 'the substation'],
    ],
    time: ['4 am', '6:30 am', 'monday', 'no daylight', 'closing set', '3:33 am', 'sunday noon', '8 am'],
    accent: ['工場', '地下'],
  },
  ambient: {
    adj: [
      'copper',
      'pale',
      'slow',
      'open',
      'distant',
      'still',
      'silver',
      'glass',
      'low',
      'misted',
      'amber',
      'white',
      'quiet',
      'blue',
      'faint',
      'hollow',
    ],
    noun: [
      'fog',
      'tide',
      'lantern',
      'glacier',
      'drift',
      'cloud',
      'moss',
      'ember',
      'snowfall',
      'heron',
      'light',
      'river',
      'lichen',
      'birch',
      'frost',
      'aurora',
    ],
    place: [
      ['in', 'the meadow'],
      ['on', 'the shore'],
      ['over', 'the high field'],
      ['at', 'the reservoir'],
      ['in', 'the pines'],
      ['above', 'the valley'],
      ['under', 'the ice'],
      ['beyond', 'the hill'],
    ],
    time: ['5 am', 'first snow', 'dusk', 'long after', '4:50 am', 'late winter', 'november', 'early march'],
    accent: ['霧', '静'],
  },
  citypop: {
    adj: [
      'seaside',
      'pastel',
      'glossy',
      'summer',
      'plastic',
      'midnight',
      'lemon',
      'crystal',
      'weekend',
      'tropical',
      'satin',
      'sunlit',
      'champagne',
      'peach',
      'ocean',
      'sapphire',
    ],
    noun: [
      'telephone',
      'convertible',
      'postcard',
      'highball',
      'sunglasses',
      'polaroid',
      'lighthouse',
      'rendezvous',
      'escalator',
      'daydream',
      'airmail',
      'love letter',
      'jukebox',
      'swimming pool',
      'cocktail',
      'walkman',
    ],
    place: [
      ['at', 'the marina'],
      ['on', 'the boulevard'],
      ['on', 'the terrace'],
      ['across', 'the bay'],
      ['at', 'the hotel bar'],
      ['on', 'the last train'],
      ['at', 'the resort'],
      ['on', 'the 22nd floor'],
    ],
    time: ['7 pm', 'after work', 'friday night', '11:59 pm', 'summer 1984', 'golden hour', 'saturday', '8:15 pm'],
    accent: ['夏', '恋'],
  },
  dnb: {
    adj: [
      'rapid',
      'liquid',
      'blue',
      'restless',
      'jagged',
      'urgent',
      'rolling',
      'heavy',
      'nocturnal',
      'phantom',
      'steel',
      'sub',
      'dark',
      'frantic',
      'deep',
      'electric',
    ],
    noun: [
      'current',
      'velocity',
      'storm',
      'transit',
      'rush',
      'reese',
      'amen',
      'breakbeat',
      'tremor',
      'voltage',
      'rain',
      'pursuit',
      'circuit',
      'jungle',
      'sirens',
      'motorway',
    ],
    place: [
      ['in', 'the underpass'],
      ['along', 'the tideline'],
      ['on', 'the night line'],
      ['in', 'zone 2'],
      ['through', 'the estate'],
      ['on', 'the last bus'],
      ['under', 'the flyover'],
      ['at', 'the rave'],
    ],
    time: ['3 am', '5:15 am', 'night bus', 'after midnight', '4 am', 'last orders', '2:22 am', 'sunrise'],
    accent: ['雨', '速'],
  },
  chiptune: {
    adj: [
      'pixel',
      'tiny',
      'bright',
      'bonus',
      'hidden',
      'turbo',
      'secret',
      'super',
      'final',
      '8-bit',
      'lucky',
      'golden',
      'mega',
      'cosmic',
      'heroic',
      'double',
    ],
    noun: [
      'cartridge',
      'sprite',
      'warp pipe',
      'boss',
      'coin',
      'power-up',
      'high score',
      'checkpoint',
      'joystick',
      'dungeon',
      'extra life',
      'save point',
      'treasure',
      'slime',
      'rocket',
      'key item',
    ],
    place: [
      ['in', 'world 3'],
      ['on', 'the overworld'],
      ['at', 'the bonus stage'],
      ['on', 'level 8'],
      ['in', 'the castle'],
      ['past', 'the last gate'],
      ['in', 'the ice cave'],
      ['on', 'the moon base'],
    ],
    time: ['press start', 'game over', 'continue?', 'player 2', 'hard mode', 'level up', 'pause', 'new game+'],
    accent: ['ゲーム', '星'],
  },
  glitch: {
    adj: [
      'broken',
      'bent',
      'stray',
      'false',
      'buffered',
      'loose',
      'corrupt',
      'null',
      'partial',
      'dithered',
      'skipped',
      'lossy',
      'aliased',
      'orphan',
      'async',
      'legacy',
    ],
    noun: [
      'packet',
      'clock',
      'error',
      'checksum',
      'bitmap',
      'interrupt',
      'overflow',
      'pointer',
      'kernel',
      'artifact',
      'handshake',
      'segment',
      'thread',
      'daemon',
      'cursor',
      'register',
    ],
    place: [
      ['in', 'the cache'],
      ['inside', 'the loop'],
      ['at', 'sector 0'],
      ['in', 'the heap'],
      ['behind', 'the firewall'],
      ['at', 'address 00'],
      ['in', 'the queue'],
      ['on', 'the wire'],
    ],
    time: ['00:00', '23:59', 'boot time', 'tick 4096', 'runtime', 'idle', '1970', 'epoch 0'],
    accent: ['誤', 'バグ'],
  },
}

/** title templates per style, [template, weight]. slots: {adj} {noun} {noun2} {prep} {place} {nn} {n} {letter} {time} {accent} */
const TEMPLATES: Record<StyleId, [string, number][]> = {
  lofi: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['tape loop no. {nn}', 0.5],
    ['{noun} study no. {nn}', 1],
    ['{noun}, {time}', 1],
    ['{adj} {noun} (take {n})', 1],
    ['{noun} / {noun2}', 1],
    ['side b: {adj} {noun}', 0.7],
    ['{adj} {noun} {accent}', 0.4],
  ],
  boombap: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{adj} loop no. {nn}', 1],
    ['{adj} {noun} (take {n})', 1],
    ['{noun} / {noun2}', 1],
    ['side b: {adj} {noun}', 0.8],
    ['{noun}, {time}', 1],
    ['{adj} {noun} {accent}', 0.3],
  ],
  synthwave: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun} {letter}–{nn}', 1],
    ['{noun}, {time}', 1],
    ['{adj} {noun} (take {n})', 0.8],
    ['{noun} / {noun2}', 1],
    ['side b: {adj} {noun}', 0.8],
    ['{adj} {noun} {accent}', 0.4],
  ],
  house: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{adj} {noun} (dub)', 1],
    ['{adj} {noun} (extended mix)', 0.6],
    ['{noun}, {time}', 1],
    ['{noun} / {noun2}', 1],
    ['{noun} {letter}–{nn}', 0.6],
    ['{adj} {noun} (take {n})', 0.6],
    ['{adj} {noun} {accent}', 0.3],
  ],
  techno: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun} {letter}–{nn}', 1.5],
    ['{noun} {nn}', 0.6],
    ['{noun}, {time}', 1],
    ['{noun} / {noun2}', 1],
    ['{adj} {noun} (take {n})', 0.6],
    ['{adj} {noun} {accent}', 0.3],
  ],
  ambient: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun}, {time}', 1],
    ['{adj} {noun}, {time}', 0.7],
    ['{noun} study no. {nn}', 1],
    ['{noun} / {noun2}', 1],
    ['{adj} {noun} (take {n})', 0.5],
    ['{adj} {noun} {accent}', 0.5],
  ],
  citypop: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun}, {time}', 1],
    ['{adj} {noun}, {time}', 0.6],
    ['{adj} {noun} for two', 0.8],
    ['{noun} / {noun2}', 1],
    ['side b: {adj} {noun}', 0.8],
    ['{adj} {noun} (take {n})', 0.5],
    ['{adj} {noun} {accent}', 0.5],
  ],
  dnb: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun} {letter}–{nn}', 1],
    ['{adj} {noun} (vip mix)', 0.6],
    ['{noun}, {time}', 1],
    ['{noun} / {noun2}', 1],
    ['{adj} {noun} (take {n})', 0.6],
    ['{adj} {noun} {accent}', 0.3],
  ],
  chiptune: [
    ['{adj} {noun}', 2.2],
    ['{noun} {prep} {place}', 1.4],
    ['{noun} {letter}–{nn}', 0.8],
    ['{adj} {noun} theme', 0.8],
    ['{noun}, {time}', 1],
    ['{noun} / {noun2}', 1],
    ['stage {nn}: {noun}', 1],
    ['{adj} {noun} {accent}', 0.3],
  ],
  glitch: [
    ['{adj} {noun}', 2.2],
    ['{noun} {letter}–{nn}', 1.5],
    ['{noun} {prep} {place}', 1.4],
    ['{noun}, {time}', 1],
    ['{noun} / {noun2}', 1.2],
    ['{adj} {noun} (take {n})', 0.8],
    ['{adj} {noun} {accent}', 0.3],
  ],
}

/** model-code letters: uppercase, no I / O (they read as numbers) */
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'.split('')

/** one candidate title from a (style-salted) stream; every slot is drawn so the stream use stays fixed */
function titleFrom(styleId: StyleId, r: Rng): string {
  const w = WORDS[styleId] ?? WORDS.lofi
  const list = TEMPLATES[styleId] ?? TEMPLATES.lofi
  const tpl = r.weighted(
    list.map((t) => t[0]),
    list.map((t) => t[1]),
  )
  // place first, then nouns that don't repeat it ("block on the block")
  const [prep, place] = r.pick(w.place)
  const nouns = w.noun.filter((n) => !place.includes(n))
  const noun = r.pick(nouns.length ? nouns : w.noun)
  const others = nouns.filter((n) => n !== noun)
  const noun2 = r.pick(others.length ? others : w.noun)
  const adjs = w.adj.filter((a) => !noun.split(' ').includes(a))
  const slots: Record<string, string> = {
    adj: r.pick(adjs.length ? adjs : w.adj),
    noun,
    noun2,
    prep,
    place,
    nn: String(r.int(10, 99)),
    n: String(r.int(2, 9)),
    letter: r.pick(LETTERS),
    time: r.pick(w.time),
    accent: r.pick(w.accent),
  }
  return tpl.replace(/\{(\w+)\}/g, (m, k: string) => slots[k] ?? m)
}

/** lowercase evocative title, deterministic for the rng; avoids anything in `taken` */
export function makeTitle(styleId: StyleId, rng: Rng, taken?: ReadonlySet<string>): string {
  const first = titleFrom(styleId, rng.fork(styleId))
  if (!taken || !taken.has(first)) return first
  for (let i = 1; i <= 8; i++) {
    const t = titleFrom(styleId, rng.fork(`${styleId}:retry${i}`))
    if (!taken.has(t)) return t
  }
  return variantTitle(first, taken)
}

/** "copper meadow" -> "copper meadow (v2)", "copper meadow (v2)" -> "copper meadow (v3)"; skips anything in `taken` */
export function variantTitle(title: string, taken?: ReadonlySet<string>): string {
  const m = /^(.*) \(v(\d+)\)$/.exec(title)
  const base = m ? m[1] : title
  let v = m ? Number(m[2]) + 1 : 2
  let out = `${base} (v${v})`
  while (taken && taken.has(out) && v < 100000) out = `${base} (v${++v})`
  return out
}

const DRUM_WORDS: Record<StyleId, string[]> = {
  lofi: ['dusty kit', 'lazy rim', 'soft brushes of hats', 'behind-the-beat snare', 'muffled kick'],
  boombap: ['swung kicks', 'cracking snare', 'head-nod break', 'chopped drums', 'knocking kick'],
  synthwave: ['gated snare', 'big tom fills', 'straight eighths', 'drum machine pulse', 'snare in a cathedral'],
  house: ['four on the floor', 'offbeat hats', 'claps on two and four', 'shuffled shakers', 'open hats on the and'],
  techno: ['kick and rumble', 'rolling hats', 'relentless four', 'rimshot clockwork', 'a kick like a door'],
  ambient: ['barely any drums', 'a lonely shaker', 'no kick to speak of', 'a ride far away', 'drums at a distance'],
  citypop: ['tight disco kit', 'sixteenth hats', 'tom fills', 'session drummer feel', 'ghosted snare'],
  dnb: ['two-step break', 'ghost snares', 'ride on the drops', 'rolling break', 'snare on the three'],
  chiptune: ['noise hats', 'square kicks', 'eight-bit snare', 'triangle kick', 'busy noise channel'],
  glitch: ['ratcheted hats', 'stuttering kit', 'bit-flipped snares', 'drums in pieces', 'skipping kick'],
}

const TAIL: Record<StyleId, string[]> = {
  lofi: ['tape wobble', 'vinyl hush', 'rain on the window', 'a warm hiss', 'worn-out tape'],
  boombap: ['chopped loop', 'sample grit', 'dusty crate feel', 'filtered bass', 'room for a verse'],
  synthwave: ['pumping octaves', 'neon arps', 'night drive', 'big reverb', 'chrome leads'],
  house: ['rubbery bass', 'dub stabs', 'till sunrise', 'warm sub', 'a long filter ride'],
  techno: ['acid line', 'one long stab', 'warehouse air', 'tunnel reverb', 'no daylight'],
  ambient: ['long drones', 'bell tones', 'slow light', 'nothing in a hurry', 'room tone'],
  citypop: ['slap-ish bass', 'walk-ups', 'seaside neon', 'bright keys', 'a sunset chorus'],
  dnb: ['reese bass', 'wide pads', 'full speed', 'sub pressure', 'rain on the pads'],
  chiptune: ['fast arps', 'square leads', 'boss level', 'pulse-width bass', 'one more life'],
  glitch: ['modal clusters', 'broken arps', 'happy accidents', 'buffer underruns', 'clicks and cuts'],
}

type Colour = 'altered' | 'thirteenth' | 'eleventh' | 'ninth' | 'add9' | 'seventh' | 'sus' | 'triad'

/** tie-break order (the old first-match priority) */
const COLOURS: Colour[] = ['altered', 'thirteenth', 'eleventh', 'ninth', 'add9', 'seventh', 'sus', 'triad']

const COLOUR_WORDS: Record<Colour, string> = {
  altered: 'altered dominants',
  thirteenth: 'lush thirteenths',
  eleventh: 'open elevenths',
  ninth: 'jazz ninths',
  add9: 'add9 shimmer',
  seventh: 'soft sevenths',
  sus: 'suspended chords',
  triad: 'plain triads',
}

const STYLE_COLOUR: Partial<Record<StyleId, Partial<Record<Colour, string>>>> = {
  dnb: { ninth: 'dark minor ninths', triad: 'bare minor triads' },
  ambient: { ninth: 'open ninths', add9: 'add9 haze', eleventh: 'open lydian colours' },
  house: { ninth: 'minor-ninth stabs' },
  techno: { ninth: 'minor-ninth drones', seventh: 'cold sevenths', triad: 'bare triads' },
  chiptune: { triad: 'plain triads' },
  citypop: { seventh: 'glossy sevenths', ninth: 'glossy ninths' },
  boombap: { seventh: 'dusty sevenths' },
}

/** chord colour from the quality, not the spelling */
function colourOf(name: string): Colour {
  switch (parseQualityName(name)) {
    case '7b9':
      return 'altered'
    case '13':
      return 'thirteenth'
    case 'm11':
    case 'maj7#11':
      return 'eleventh'
    case 'm9':
    case 'maj9':
    case '9':
      return 'ninth'
    case 'add9':
    case 'madd9':
      return 'add9'
    case 'maj7':
    case 'm7':
    case '7':
    case 'm7b5':
    case 'dim7':
    case '6':
    case 'm6':
      return 'seventh'
    case 'sus2':
    case 'sus4':
    case '7sus4':
      return 'sus'
    default:
      return 'triad'
  }
}

/** a count only reads well for a short loop; larger song-wide counts just say the colour */
const COUNT_WORDS = ['', 'one', 'two', 'three', 'four']

/** describe the chord colour that fills most of the song, plus its shape and any spice */
function harmonyWords(styleId: StyleId, chords: Chord[]): string {
  const valid = chords.filter((c) => Number.isFinite(c.length) && c.length > 0)
  if (valid.length === 0) return ''
  const share = new Map<Colour, number>()
  let total = 0
  for (const c of valid) {
    const col = colourOf(c.name)
    share.set(col, (share.get(col) ?? 0) + c.length)
    total += c.length
  }
  let dom: Colour = 'triad'
  let best = -1
  for (const col of COLOURS) {
    const v = share.get(col) ?? 0
    if (v > best) {
      best = v
      dom = col
    }
  }
  const word = STYLE_COLOUR[styleId]?.[dom] ?? COLOUR_WORDS[dom]
  // spice: a few altered dominants / 13ths that don't define the song
  let spice = ''
  for (const col of ['altered', 'thirteenth'] as Colour[]) {
    const v = share.get(col) ?? 0
    if (col === dom || v <= 0 || v / total >= 0.25) continue
    const short = valid.every((c) => colourOf(c.name) !== col || c.length <= 8)
    spice =
      col === 'altered' ? (short ? ' with 7b9 turnarounds' : ' and a few altered dominants') : ' and a 13th or two'
    break
  }
  // shape: distinct chords that last a bar or more (2-beat turnarounds aside)
  const long = valid.filter((c) => c.length >= STEPS_PER_BAR)
  const distinct = new Set((long.length ? long : valid).map((c) => c.name)).size
  let phrase = word
  if (distinct === 1) phrase = `${word}, one chord held`
  else if (distinct === 2) phrase = `${word} on a two-chord loop`
  else if (dom === 'triad' && distinct < COUNT_WORDS.length) phrase = `${COUNT_WORDS[distinct]} ${word}`
  return (phrase + spice).length <= 50 ? phrase + spice : word + spice
}

/** one lowercase line: "dusty kit, jazz ninths, tape wobble. 84 bpm in a minor." */
export function makeDescription(
  styleId: StyleId,
  chords: Chord[],
  bpm: number,
  key: PitchClass,
  scale: ScaleId,
  rng: Rng,
): string {
  const parts = [
    rng.pick(DRUM_WORDS[styleId] ?? DRUM_WORDS.lofi),
    harmonyWords(styleId, chords),
    rng.pick(TAIL[styleId] ?? TAIL.lofi),
  ]
  return `${parts.filter((p) => p !== '').join(', ')}. ${bpm} bpm in ${keyName(key, scale).toLowerCase()}.`
}

export const COVER_PALETTE = ['#3a7bff', '#27c76f', '#f2f2f2', '#ff5b1f', '#0f0e12', '#d0d1d2', '#fab413']

/** map te accent colours onto the op–1 palette */
const NEAREST: Record<string, string> = { '#0071bb': '#3a7bff', '#006837': '#27c76f', '#f05a24': '#ff5b1f' }

/** cover variants lean on a style's personality */
const VARIANTS: Record<StyleId, number[]> = {
  lofi: [0, 2, 4],
  boombap: [1, 3, 5],
  synthwave: [2, 4, 5],
  house: [0, 1, 3],
  techno: [1, 3, 5],
  ambient: [0, 2, 4],
  citypop: [2, 3, 4],
  dnb: [1, 4, 5],
  chiptune: [3, 5, 1],
  glitch: [5, 1, 3],
}

export function makeCover(styleId: StyleId, accent: string, rng: Rng): CoverSpec {
  const lead =
    NEAREST[accent.toLowerCase()] ??
    (COVER_PALETTE.includes(accent.toLowerCase()) ? accent.toLowerCase() : rng.pick(COVER_PALETTE))
  const n = rng.int(2, 4)
  const rest = rng.shuffle(COVER_PALETTE.filter((c) => c !== lead))
  return {
    variant: rng.pick(VARIANTS[styleId] ?? [0, 1, 2, 3, 4, 5]),
    colors: [lead, ...rest.slice(0, n - 1)],
    seed: rng.int(1, 0x7fffffff),
  }
}
