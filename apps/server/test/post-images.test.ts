import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { decodePostImage, imageByteLimit } from '../src/content/images.js'
import { renderContent } from '../src/content/render.js'

const id = 'a7e81426-556f-4bc3-b4c0-70a8665cc51c'

describe('article images', () => {
  it.each([
    ['png', 'image/png'],
    ['jpg', 'image/jpeg'],
    ['webp', 'image/webp'],
  ])(
    'recognizes a real %s independently of its filename or declared type',
    async (suffix, mediaType) => {
      const bytes = await readFile(new URL(`./fixtures/pixel.${suffix}`, import.meta.url))
      expect(decodePostImage(id, bytes.toString('base64'))).toEqual({ id, data: bytes, mediaType })
      expect(decodePostImage(id, bytes.subarray(0, bytes.length - 4).toString('base64'))).toBeNull()
    },
  )

  it('bounds uploaded data and keeps article images on the host', () => {
    expect(decodePostImage(id, Buffer.alloc(imageByteLimit + 1).toString('base64'))).toBeNull()
    expect(decodePostImage(id, '<not an image>')).toBeNull()
    const html = renderContent(
      `![local](/blog/api/images/${id})\n![remote](https://example.org/photo.jpg)\n![other](/blog/elsewhere)\n![inline](data:image/png;base64,AAAA)`,
      'markdown',
    )
    expect(html.match(/<img\b/g)).toHaveLength(1)
    expect(html).toContain(`src="/blog/api/images/${id}"`)
    expect(html).toContain('alt="local"')
  })
})
