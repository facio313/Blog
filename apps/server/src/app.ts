import helmet from '@fastify/helmet'
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { PostRepository, type ListPostFilters } from './repository.js'
import { registerAuthoring } from './authoring.js'
import { renderArticleDocument } from './article-document.js'
import { renderNotesDocument } from './notes-document.js'
import { fetchWebShell } from './public-document.js'
import type { AuthorAuthOptions } from './author-auth.js'
import { renderFeed, renderSitemap } from './syndication.js'

const listQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(80).optional(),
  tag: z.string().trim().max(80).optional(),
  month: z
    .string()
    .regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
})

const slugParamsSchema = z.object({
  slug: z.string().trim().min(1).max(200),
})

function listFilters(data: z.output<typeof listQuerySchema>): ListPostFilters {
  return {
    page: data.page,
    limit: data.limit,
    ...(data.q ? { query: data.q } : {}),
    ...(data.category ? { category: data.category } : {}),
    ...(data.tag ? { tag: data.tag } : {}),
    ...(data.month ? { month: data.month } : {}),
  }
}

function unavailableDocument(error: unknown, request: FastifyRequest, reply: FastifyReply) {
  request.log.error(
    { name: error instanceof Error ? error.name : 'Error' },
    'public document unavailable',
  )
  return reply
    .status(503)
    .header('Retry-After', '30')
    .type('text/html; charset=utf-8')
    .send(
      '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>페이지를 열 수 없습니다 — Bonifacio Notes</title><main><h1>지금은 페이지를 열 수 없습니다.</h1><p>잠시 후 다시 시도해 주세요.</p><a href="">다시 시도하기</a> · <a href="/blog/">블로그 홈</a></main></html>',
    )
}

export interface BuildAppOptions {
  pool: Pool
  publicBaseUrl: string
  webShellUrl?: string
  logger?: FastifyServerOptions['logger']
  author?: AuthorAuthOptions | undefined
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    // Generated article slugs may exceed the router's default 100 characters.
    routerOptions: { maxParamLength: 200 },
    trustProxy: '127.0.0.1',
    bodyLimit: 64 * 1024,
  })
  const repository = new PostRepository(options.pool)
  const shellUrl = options.webShellUrl ?? 'http://127.0.0.1:5176/blog/index.html'
  async function publicArticle(slug: string) {
    const post = await repository.findBySlug(slug)
    if (!post) return null
    const [related, neighbors] = await Promise.all([
      repository.related(post.category, post.slug),
      repository.neighbors(post.slug),
    ])
    return { post, related, neighbors }
  }
  async function listPage(filters: ListPostFilters) {
    const result = await repository.list(filters)
    return {
      ...result,
      page: filters.page,
      limit: filters.limit,
      pages: Math.max(1, Math.ceil(result.total / filters.limit)),
    }
  }

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })

  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store')
    return payload
  })

  app.get('/blog/api/health', async (_request, reply) => {
    try {
      await options.pool.query('SELECT 1')
      return { ok: true }
    } catch {
      return reply.status(503).send({ ok: false })
    }
  })

  app.get('/blog/api/posts', async (request, reply) => {
    const parsed = listQuerySchema.safeParse(request.query)
    if (!parsed.success) {
      return reply.status(400).send({ error: 'invalid_query' })
    }
    return listPage(listFilters(parsed.data))
  })

  app.get('/blog/api/posts/:slug', async (request, reply) => {
    const parsed = slugParamsSchema.safeParse(request.params)
    if (!parsed.success) return reply.status(400).send({ error: 'invalid_slug' })

    const article = await publicArticle(parsed.data.slug)
    if (!article) return reply.status(404).send({ error: 'post_not_found' })
    return article
  })

  app.get('/blog/api/meta', async () => {
    const [categories, months, stats] = await Promise.all([
      repository.categories(),
      repository.publicationMonths(),
      repository.stats(),
    ])
    return { categories, months, stats }
  })

  app.get('/blog/feed.xml', async (_request, reply) => {
    const { items } = await repository.list({ page: 1, limit: 20 })
    return reply
      .type('application/rss+xml; charset=utf-8')
      .send(renderFeed(options.publicBaseUrl, items))
  })

  app.get('/blog/sitemap.xml', async (_request, reply) => {
    const slugs = await repository.publishedSlugs()
    return reply
      .type('application/xml; charset=utf-8')
      .send(renderSitemap(options.publicBaseUrl, slugs))
  })

  await registerAuthoring(app, options.pool, options.author)

  for (const path of ['/blog/notes', '/blog/notes/']) {
    app.get(path, { errorHandler: unavailableDocument }, async (request, reply) => {
      const parsed = listQuerySchema.safeParse(request.query)
      reply.type('text/html; charset=utf-8')
      if (!parsed.success) {
        return reply
          .code(400)
          .header('X-Robots-Tag', 'noindex')
          .send(renderNotesDocument(await fetchWebShell(shellUrl), options.publicBaseUrl))
      }
      const filters = listFilters({ ...parsed.data, limit: 12 })
      const [shell, page] = await Promise.all([fetchWebShell(shellUrl), listPage(filters)])
      if (filters.query) reply.header('X-Robots-Tag', 'noindex')
      return reply.send(renderNotesDocument(shell, options.publicBaseUrl, { filters, ...page }))
    })
  }

  app.get<{ Params: { '*': string } }>(
    '/blog/posts/*',
    { errorHandler: unavailableDocument },
    async (request, reply) => {
      const slug = request.params['*'].replace(/\/$/, '')
      const valid = slug.length > 0 && slug.length <= 200 && !slug.includes('/')
      const [shell, article] = await Promise.all([
        fetchWebShell(shellUrl),
        valid ? publicArticle(slug) : null,
      ])
      if (!article) reply.code(404).header('X-Robots-Tag', 'noindex')
      return reply
        .type('text/html; charset=utf-8')
        .send(renderArticleDocument(shell, options.publicBaseUrl, slug, article))
    },
  )

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.status(404).send({ error: 'not_found' })
  })

  app.setErrorHandler(async (error, request, reply) => {
    request.log.error({ error }, 'request failed')
    return reply.status(500).send({ error: 'internal_error' })
  })

  return app
}
