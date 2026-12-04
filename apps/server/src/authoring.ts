import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { authorSession, createAuthorGuard, type AuthorAuthOptions } from './author-auth.js'
import { AuthorPostError, AuthorRepository } from './author-repository.js'
import {
  authorFieldsSchema,
  exportMarkdown,
  importMarkdown,
  MarkdownFileError,
  markdownBodySchema,
} from './content/markdown-file.js'
import { redactSensitiveContent } from './content/redaction.js'
import { renderContent } from './content/render.js'
import { decodePostImage, imageByteLimit, type PostImage } from './content/images.js'

const imageSchema = z.object({
  id: z.uuid(),
  data: z.string().max(4 * Math.ceil(imageByteLimit / 3)),
})
const saveSchema = authorFieldsSchema.extend({
  action: z.enum(['draft', 'publish']),
  image: imageSchema.optional(),
})
const updateSchema = authorFieldsSchema.extend({
  action: z.enum(['draft', 'publish', 'unpublish']),
  version: z.number().int().positive(),
  image: imageSchema.optional(),
})
const idSchema = z.object({ id: z.string().min(1).max(200) })
const slugSchema = z.object({ slug: z.string().min(1).max(200) })
const importSchema = z.object({
  filename: z.string().min(1).max(255),
  markdown: markdownBodySchema,
})
const previewSchema = z.object({ contentRaw: markdownBodySchema })

export async function registerAuthoring(
  app: FastifyInstance,
  pool: Pool,
  options?: AuthorAuthOptions,
): Promise<void> {
  const repository = new AuthorRepository(pool)
  const sendImage = async (params: unknown, reply: FastifyReply, authorView: boolean) => {
    const input = z.object({ id: z.uuid() }).safeParse(params)
    if (!input.success) return reply.status(404).send({ error: 'image_not_found' })
    const result = await pool.query<{ media_type: string; data: Buffer }>(
      `SELECT i.media_type, i.data FROM post_images i JOIN posts p ON p.id = i.post_id
       WHERE i.id = $1 AND p.status <> 'quarantined'
         AND ($2::boolean OR (i.in_public_version AND p.status = 'published'))`,
      [input.data.id, authorView],
    )
    const image = result.rows[0]
    if (!image) return reply.status(404).send({ error: 'image_not_found' })
    return reply.type(image.media_type).send(image.data)
  }
  app.get('/blog/api/images/:id', (request, reply) => sendImage(request.params, reply, false))
  await app.register(
    async (author) => {
      author.addHook('onRequest', createAuthorGuard(options))
      author.setErrorHandler(async (error, request, reply) => {
        if (error instanceof AuthorPostError) {
          return reply.status(error.statusCode).send({ error: error.code })
        }
        if (error instanceof MarkdownFileError) {
          return reply.status(400).send({ error: error.message })
        }
        if (error instanceof z.ZodError) {
          return reply.status(400).send({ error: 'invalid_author_input' })
        }
        if (error instanceof Error && 'statusCode' in error) {
          if (error.statusCode === 413) return reply.status(413).send({ error: 'file_too_large' })
          if (error.statusCode === 400 || error.statusCode === 415) {
            return reply.status(error.statusCode).send({ error: 'invalid_author_input' })
          }
        }
        // Driver/parser exceptions may contain private content. Log only the failure category.
        request.log.error({ category: 'author_request_failed' }, 'author request failed')
        return reply.status(500).send({ error: 'internal_error' })
      })

      author.get('/session', async () => authorSession(options))
      author.get('/images/:id', (request, reply) => sendImage(request.params, reply, true))
      author.get('/posts', async () => ({ items: await repository.list() }))
      author.get('/posts/by-slug/:slug', async (request) => {
        const { slug } = slugSchema.parse(request.params)
        return { post: await repository.find(slug, true) }
      })
      author.get('/posts/:id', async (request) => {
        const { id } = idSchema.parse(request.params)
        return { post: await repository.find(id) }
      })
      author.post('/preview', { bodyLimit: 1024 * 1024 }, async (request) => {
        const { contentRaw } = previewSchema.parse(request.body)
        return { contentHtml: renderContent(contentRaw, 'markdown', true) }
      })
      author.post('/import', { bodyLimit: 1024 * 1024 }, async (request) => {
        const { filename, markdown } = importSchema.parse(request.body)
        return importMarkdown(filename, markdown)
      })
      author.post('/export', { bodyLimit: 1024 * 1024 }, async (request) => {
        return exportMarkdown(authorFieldsSchema.parse(request.body))
      })
      author.post('/posts', { bodyLimit: 1024 * 1024 }, async (request, reply) => {
        const data = saveSchema.parse(request.body)
        const failure = publicationError(data)
        if (failure) return reply.status(422).send({ error: failure })
        const post = await repository.save(
          data,
          data.action,
          authorSession(options).user,
          undefined,
          readImage(data.image),
        )
        return reply.status(201).send({ post })
      })
      author.put('/posts/:id', { bodyLimit: 1024 * 1024 }, async (request, reply) => {
        const { id } = idSchema.parse(request.params)
        const data = updateSchema.parse(request.body)
        const failure = publicationError(data)
        if (failure) return reply.status(422).send({ error: failure })
        const post = await repository.save(
          data,
          data.action,
          authorSession(options).user,
          {
            id,
            version: data.version,
          },
          readImage(data.image),
        )
        return { post }
      })
    },
    { prefix: '/blog/api/author' },
  )
}

function readImage(input: z.infer<typeof imageSchema> | undefined): PostImage | undefined {
  if (!input) return undefined
  const image = decodePostImage(input.id, input.data)
  if (!image) throw new MarkdownFileError('invalid_image')
  return image
}

function publicationError(data: Omit<z.infer<typeof updateSchema>, 'version'>): string | null {
  if (data.action !== 'publish') return null
  if (!data.title.trim() || !data.contentRaw.trim()) {
    return 'publication_requires_content'
  }
  const sensitive = redactSensitiveContent(
    [data.title, data.description, data.category, ...data.tags, data.contentRaw].join('\n'),
  )
  return sensitive.reasons.length > 0 ? 'sensitive_content' : null
}
