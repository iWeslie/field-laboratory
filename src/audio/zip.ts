// a plain zip archive (parity B13: a tape's four track files, stems, snapshots in one download): stored entries, no
// compression (wav barely compresses), crc-32, utf-8 names. enough for every unzip tool; no dependency.

export interface ZipEntry {
  name: string
  data: Uint8Array
}

let table: Uint32Array | null = null

export function crc32(data: Uint8Array): number {
  if (!table) {
    table = new Uint32Array(256)
    for (let n = 0; n < 256; n++) {
      let c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c >>> 0
    }
  }
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = table[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** the zip file's bytes */
export function zipBytes(entries: readonly ZipEntry[], date = new Date()): Uint8Array {
  const enc = new TextEncoder()
  const dosTime = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | ((date.getSeconds() >> 1) & 31)
  const dosDate =
    (((date.getFullYear() - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31)
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0
  for (const e of entries) {
    const name = enc.encode(e.name)
    const crc = crc32(e.data)
    const size = e.data.length
    const local = new Uint8Array(30 + name.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(6, 0x0800, true) // utf-8 names
    lv.setUint16(8, 0, true) // stored
    lv.setUint16(10, dosTime, true)
    lv.setUint16(12, dosDate, true)
    lv.setUint32(14, crc, true)
    lv.setUint32(18, size, true)
    lv.setUint32(22, size, true)
    lv.setUint16(26, name.length, true)
    lv.setUint16(28, 0, true)
    local.set(name, 30)
    const central = new Uint8Array(46 + name.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(8, 0x0800, true)
    cv.setUint16(10, 0, true)
    cv.setUint16(12, dosTime, true)
    cv.setUint16(14, dosDate, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, size, true)
    cv.setUint32(24, size, true)
    cv.setUint16(28, name.length, true)
    cv.setUint32(42, offset, true)
    central.set(name, 46)
    locals.push(local, e.data)
    centrals.push(central)
    offset += local.length + size
  }
  const cdSize = centrals.reduce((n, c) => n + c.length, 0)
  const tail = new Uint8Array(22)
  const tv = new DataView(tail.buffer)
  tv.setUint32(0, 0x06054b50, true)
  tv.setUint16(8, entries.length, true)
  tv.setUint16(10, entries.length, true)
  tv.setUint32(12, cdSize, true)
  tv.setUint32(16, offset, true)
  const out = new Uint8Array(offset + cdSize + 22)
  let o = 0
  for (const part of [...locals, ...centrals, tail]) {
    out.set(part, o)
    o += part.length
  }
  return out
}

/** the entries back (tests; stored entries only) */
export function unzip(bytes: Uint8Array): ZipEntry[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const dec = new TextDecoder()
  const out: ZipEntry[] = []
  let o = 0
  while (o + 30 <= bytes.length && v.getUint32(o, true) === 0x04034b50) {
    const size = v.getUint32(o + 18, true)
    const nl = v.getUint16(o + 26, true)
    const xl = v.getUint16(o + 28, true)
    const name = dec.decode(bytes.subarray(o + 30, o + 30 + nl))
    const start = o + 30 + nl + xl
    out.push({ name, data: bytes.slice(start, start + size) })
    o = start + size
  }
  return out
}
