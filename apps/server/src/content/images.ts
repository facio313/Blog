import { crc32 } from 'node:zlib'

export const imageByteLimit = 512 * 1024
export const imageUrlPattern = /^\/blog\/api\/images\/([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})$/

interface ImageInfo {
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp'
  width: number
  height: number
}

export interface PostImage {
  id: string
  mediaType: ImageInfo['mediaType']
  data: Buffer
}

function inspectPng(data: Buffer): ImageInfo | null {
  if (data.length < 45 || !data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return null
  if (data.readUInt32BE(8) !== 13 || data.toString('ascii', 12, 16) !== 'IHDR') return null
  let hasPixels = false
  for (let offset = 8; offset + 12 <= data.length; ) {
    const size = data.readUInt32BE(offset)
    const end = offset + 8 + size
    if (end + 4 > data.length || crc32(data.subarray(offset + 4, end)) !== data.readUInt32BE(end))
      return null
    const type = data.toString('latin1', offset + 4, offset + 8)
    if (type === 'IDAT' && size) hasPixels = true
    if (type === 'IEND') {
      return hasPixels && size === 0 && end + 4 === data.length
        ? { mediaType: 'image/png', width: data.readUInt32BE(16), height: data.readUInt32BE(20) }
        : null
    }
    offset = end + 4
  }
  return null
}

function inspectJpeg(data: Buffer): ImageInfo | null {
  if (
    data.length < 12 ||
    data.readUInt16BE(0) !== 0xffd8 ||
    data.readUInt16BE(data.length - 2) !== 0xffd9
  )
    return null
  let frame: ImageInfo | null = null
  for (let offset = 2; offset + 4 < data.length; ) {
    if (data[offset++] !== 0xff) return null
    while (data[offset] === 0xff) offset++
    if (offset + 3 > data.length) return null
    const marker = data[offset++]!
    const size = data.readUInt16BE(offset)
    if (size < 2 || offset + size > data.length - 2) return null
    if ([0xc0, 0xc1, 0xc2].includes(marker) && size >= 11) {
      frame = {
        mediaType: 'image/jpeg',
        height: data.readUInt16BE(offset + 3),
        width: data.readUInt16BE(offset + 5),
      }
    }
    if (marker === 0xda) return size >= 8 && offset + size < data.length - 2 ? frame : null
    offset += size
  }
  return null
}

function inspectWebp(data: Buffer): ImageInfo | null {
  if (
    data.length < 26 ||
    data.toString('latin1', 0, 4) !== 'RIFF' ||
    data.toString('latin1', 8, 12) !== 'WEBP' ||
    data.readUInt32LE(4) !== data.length - 8
  )
    return null
  let frame: ImageInfo | null = null
  let canvas: { width: number; height: number } | undefined
  let offset = 12
  while (offset + 8 <= data.length) {
    const type = data.toString('latin1', offset, offset + 4)
    const size = data.readUInt32LE(offset + 4)
    const start = offset + 8
    offset = start + size + (size % 2)
    if (offset > data.length) return null
    if (type === 'ANIM' || type === 'ANMF') return null
    if (type === 'VP8X') {
      if (size !== 10 || (data[start]! & 0x02) !== 0) return null
      canvas = {
        width: data.readUIntLE(start + 4, 3) + 1,
        height: data.readUIntLE(start + 7, 3) + 1,
      }
    }
    if (type === 'VP8 ' && size > 10 && data.readUIntLE(start + 3, 3) === 0x2a019d) {
      frame = {
        mediaType: 'image/webp',
        width: data.readUInt16LE(start + 6) & 0x3fff,
        height: data.readUInt16LE(start + 8) & 0x3fff,
      }
    }
    if (type === 'VP8L' && size > 5 && data[start] === 0x2f) {
      const dimensions = data.readUInt32LE(start + 1)
      frame = {
        mediaType: 'image/webp',
        width: (dimensions & 0x3fff) + 1,
        height: ((dimensions >>> 14) & 0x3fff) + 1,
      }
    }
  }
  if (canvas && (canvas.width !== frame?.width || canvas.height !== frame.height)) return null
  return offset === data.length ? frame : null
}

export function decodePostImage(id: string, encoded: string): PostImage | null {
  if (!encoded.length || encoded.length > 4 * Math.ceil(imageByteLimit / 3)) return null
  const data = Buffer.from(encoded, 'base64')
  if (data.length > imageByteLimit || data.toString('base64') !== encoded) return null
  const image = inspectPng(data) ?? inspectJpeg(data) ?? inspectWebp(data)
  if (!image || image.width < 1 || image.height < 1 || image.width * image.height > 16_777_216)
    return null
  return { id, mediaType: image.mediaType, data }
}
