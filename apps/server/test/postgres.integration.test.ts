import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type { FastifyInstance } from 'fastify'
import { load } from 'cheerio'
import type { Pool } from 'pg'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { buildApp } from '../src/app.js'
import { createPool, migrateDatabase } from '../src/database.js'
import { seedFromBundle } from '../src/seed.js'
import type { SeedBundle } from '../src/types.js'
import { createRandomTestDatabase, type TestDatabase } from './postgres-test-database.js'

const workspaceRoot = fileURLToPath(new URL('../../../', import.meta.url))
const bundlePath = path.join(workspaceRoot, 'content/seed/posts.json')
const publicBaseUrl = 'https://notes.example.test/blog'

describe.sequential('PostgreSQL migration, seed, and public API', () => {
  let database: TestDatabase
  let pool: Pool
  let app: FastifyInstance
  let bundle: SeedBundle
  let firstMigrations: string[]
  let secondMigrations: string[]
  let firstSeedChanged = -1
  let secondSeedChanged = -1

  beforeAll(async () => {
    database = await createRandomTestDatabase()
    pool = createPool(database.databaseUrl)
    firstMigrations = await migrateDatabase(pool)
    secondMigrations = await migrateDatabase(pool)
    const firstSeed = await seedFromBundle(pool, bundlePath)
    const secondSeed = await seedFromBundle(pool, bundlePath)
    bundle = firstSeed.bundle
    firstSeedChanged = firstSeed.changed
    secondSeedChanged = secondSeed.changed
    app = await buildApp({ pool, publicBaseUrl, logger: false })
    await app.ready()
  }, 30_000)

  afterAll(async () => {
    await app?.close()
    await pool?.end()
    await database?.drop()
  }, 30_000)

  it('uses a collision-resistant isolated database and idempotent migration/seed flow', async () => {
    expect(database.databaseName).toMatch(/^bonifacio_test_\d+_[a-f0-9]{12}$/)
    expect(firstMigrations).toEqual(['001_initial.sql', '002_authoring.sql', '003_post_images.sql'])
    expect(secondMigrations).toEqual([])
    expect(firstSeedChanged).toBe(121)
    expect(secondSeedChanged).toBe(0)

    const counts = await pool.query<{ total: string; published: string; quarantined: string }>(`
      SELECT
        count(*)::text AS total,
        count(*) FILTER (WHERE status = 'published')::text AS published,
        count(*) FILTER (WHERE status = 'quarantined')::text AS quarantined
      FROM posts
    `)
    expect(counts.rows[0]).toEqual({ total: '121', published: '32', quarantined: '1' })
  })

  it('serves health, metadata, and only published rows through the API', async () => {
    const health = await app.inject({ method: 'GET', url: '/blog/api/health' })
    expect(health.statusCode).toBe(200)
    expect(health.json()).toEqual({ ok: true })

    const list = await app.inject({ method: 'GET', url: '/blog/api/posts?limit=50' })
    expect(list.statusCode).toBe(200)
    expect(list.headers['cache-control']).toBe('no-store')
    const listPayload = list.json<{
      items: Array<{ slug: string; category: string }>
      total: number
      pages: number
    }>()
    expect(listPayload.total).toBe(32)
    expect(listPayload.items).toHaveLength(32)
    expect(listPayload.pages).toBe(1)

    const publicSlugs = new Set(
      bundle.posts.filter((post) => post.status === 'published').map((post) => post.slug),
    )
    expect(listPayload.items.every((post) => publicSlugs.has(post.slug))).toBe(true)

    const meta = await app.inject({ method: 'GET', url: '/blog/api/meta' })
    expect(meta.statusCode).toBe(200)
    const metaPayload = meta.json<{ stats: { posts: number; categories: number } }>()
    expect(metaPayload.stats.posts).toBe(32)
    expect(metaPayload.stats.categories).toBeGreaterThan(0)
  })

  it('links adjacent public articles in list order across dates, ties and the undated boundary', async () => {
    const category = 'Neighbor fixture'
    await pool.query(
      `INSERT INTO posts (id, slug, source_path, source_path_nfc, source_hash, title, category,
         content_format, content_raw, content_html, reading_minutes, status, published_at)
       SELECT id,id,id,id,id,'Tied article',$1,'markdown','body','<p>body</p>',1,status,published::timestamptz
       FROM (VALUES ('neighbor-a','published','2099-01-01Z'),('neighbor-b','draft','2099-01-01Z'),
         ('neighbor-c','published','2099-01-01Z'),('neighbor-x','published',NULL),
         ('neighbor-z','published',NULL)) AS sample(id,status,published)`,
      [category],
    )
    try {
      type Link = { slug: string; title: string; category: string }
      const response = await app.inject({ url: '/blog/api/posts?limit=50' })
      const ordered = response
        .json<{ items: Link[] }>()
        .items.map(({ slug, title, category }) => ({ slug, title, category }))
      expect(ordered.slice(0, 2).map((post) => post.slug)).toEqual(['neighbor-a', 'neighbor-c'])
      expect(ordered.slice(-2).map((post) => post.slug)).toEqual(['neighbor-x', 'neighbor-z'])
      const solitary = ordered.find((post) => post.category === 'JSP')!
      for (const slug of ['neighbor-a', 'neighbor-c', solitary.slug, 'neighbor-x', 'neighbor-z']) {
        const index = ordered.findIndex((post) => post.slug === slug)
        const detail = await app.inject({ url: `/blog/api/posts/${encodeURIComponent(slug)}` })
        expect(detail.statusCode).toBe(200)
        const data = detail.json<{
          neighbors: { previous: Link | null; next: Link | null }
          related: Link[]
        }>()
        expect(data.neighbors).toEqual({
          previous: ordered[index - 1] ?? null,
          next: ordered[index + 1] ?? null,
        })
        if (slug === solitary.slug) expect(data.related).toEqual([])
      }
    } finally {
      await pool.query('DELETE FROM posts WHERE category = $1', [category])
    }
  })

  it('counts and filters public months across Seoul midnight, including undated notes only in the full list', async () => {
    const category = 'Archive month fixture'
    await pool.query(
      `INSERT INTO posts (
        id, slug, source_path, source_path_nfc, source_hash, title, category, tags,
        content_format, content_raw, content_html, reading_minutes, status, published_at
      )
      SELECT id, id, id, id, id, 'Archive sample', $1, ARRAY['calendar'],
             'markdown', 'body', '<p>body</p>', 1, status, published::timestamptz
      FROM (VALUES
        ('archive-dec', 'published', '2080-12-31T14:59:59Z'),
        ('archive-jan', 'published', '2080-12-31T15:00:00Z'),
        ('archive-null', 'published', NULL),
        ('archive-hidden', 'draft', '2091-07-15T00:00:00Z')
      ) AS sample(id, status, published)`,
      [category],
    )
    try {
      const meta = await app.inject({ url: '/blog/api/meta' })
      const { months } = meta.json<{ months: Array<{ month: string; count: number }> }>()
      expect(months.slice(0, 2)).toEqual([
        { month: '2081-01', count: 1 },
        { month: '2080-12', count: 1 },
      ])
      expect(months.some((entry) => entry.month === '2091-07')).toBe(false)
      const filters = new URLSearchParams({ category, tag: 'calendar', q: 'sample' })
      for (const [month, expected] of [
        ['2080-12', ['archive-dec']],
        ['2081-01', ['archive-jan']],
        ['', ['archive-jan', 'archive-dec', 'archive-null']],
      ] as const) {
        const response = await app.inject({
          url: `/blog/api/posts?${filters}${month ? `&month=${month}` : ''}`,
        })
        expect(response.statusCode).toBe(200)
        expect(
          response.json<{ items: Array<{ slug: string }> }>().items.map((p) => p.slug),
        ).toEqual(expected)
      }
      for (const invalid of ['0000-01', '2023-00', '2023-13', '2023-1', '2023-01-01']) {
        const response = await app.inject({ url: `/blog/api/posts?month=${invalid}` })
        expect(response.statusCode).toBe(400)
      }
    } finally {
      await pool.query('DELETE FROM posts WHERE category = $1', [category])
    }
  })

  it('syndicates the latest published summaries and indexes every canonical public post', async () => {
    const headers = { host: 'alias.example.test' }
    const feed = await app.inject({ url: '/blog/feed.xml', headers })
    expect(feed.statusCode).toBe(200)
    expect(feed.headers['content-type']).toBe('application/rss+xml; charset=utf-8')
    const rss = load(feed.body, { xml: true })
    expect(rss('rss').attr('version')).toBe('2.0')
    expect(rss('channel > link').text()).toBe(`${publicBaseUrl}/`)
    expect(rss('atom\\:link').attr('href')).toBe(`${publicBaseUrl}/feed.xml`)
    const latest = await app.inject({ url: '/blog/api/posts?limit=20' })
    const expectedLinks = latest
      .json<{ items: { slug: string }[] }>()
      .items.map((post) => `${publicBaseUrl}/posts/${encodeURIComponent(post.slug)}`)
    expect(
      rss('item > link')
        .map((_, element) => rss(element).text())
        .get(),
    ).toEqual(expectedLinks)
    expect(
      rss('item > guid')
        .map((_, element) => rss(element).text())
        .get(),
    ).toEqual(expectedLinks)

    const sitemap = await app.inject({ url: '/blog/sitemap.xml', headers })
    expect(sitemap.statusCode).toBe(200)
    expect(sitemap.headers['content-type']).toBe('application/xml; charset=utf-8')
    const xml = load(sitemap.body, { xml: true })
    expect(xml('urlset').attr('xmlns')).toBe('http://www.sitemaps.org/schemas/sitemap/0.9')
    const publicUrls = bundle.posts
      .filter((post) => post.status === 'published')
      .map((post) => `${publicBaseUrl}/posts/${encodeURIComponent(post.slug)}`)
    expect(
      xml('url > loc')
        .map((_, element) => xml(element).text())
        .get()
        .sort(),
    ).toEqual([`${publicBaseUrl}/`, ...publicUrls].sort())
  })

  it('lets readers follow the native collection links, search and page through the same public rows as the API', async () => {
    const shell = await readFile(path.join(workspaceRoot, 'apps/web/index.html'), 'utf8')
    const shellFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () => new Response(shell, { headers: { 'content-type': 'text/html' } }),
      )
    try {
      const first = load((await app.inject({ url: '/blog/notes/' })).body)
      expect(first('#root noscript')).toHaveLength(0)
      expect(first('a[rel="prev"]')).toHaveLength(0)
      expect(first('ol h2 > a')).toHaveLength(12)
      const next = first('a[rel="next"]').attr('href')!
      const second = load((await app.inject({ url: next })).body)
      expect(second('a[rel="prev"]').attr('href')).toBe('/blog/notes')
      const api = (await app.inject({ url: '/blog/api/posts?page=2' })).json<{
        items: Array<{ slug: string }>
      }>()
      expect(
        second('ol h2 > a')
          .map((_, link) => second(link).attr('href'))
          .get(),
      ).toEqual(api.items.map((p) => '/blog/posts/' + encodeURIComponent(p.slug)))
      const detail = load(
        (await app.inject({ url: second('ol h2 > a').first().attr('href')! })).body,
      )
      expect(detail('#root a[href="/blog/notes"]')).toHaveLength(1)
      expect(detail('#root noscript')).toHaveLength(0)

      const post = bundle.posts.find(
        (item) => item.status === 'published' && item.tags.length && item.publishedAt,
      )!
      const month = new Intl.DateTimeFormat('sv-SE', {
        timeZone: 'Asia/Seoul',
        year: 'numeric',
        month: '2-digit',
      }).format(new Date(post.publishedAt!))
      const params = new URLSearchParams({
        category: post.category,
        tag: post.tags[0]!,
        q: post.title,
        month,
      })
      const narrowed = await app.inject({ url: '/blog/notes?' + params + '&view=list&page=1' })
      expect(narrowed.statusCode).toBe(200)
      expect(narrowed.headers['x-robots-tag']).toBe('noindex')
      const filtered = load(narrowed.body)
      expect(JSON.parse(filtered('#blog-notes-data').text())).toMatchObject({
        criteria: { category: post.category, tag: post.tags[0], query: post.title, month },
        items: [{ slug: post.slug }],
        page: 1,
        limit: 12,
      })
      expect(filtered('li h2 a').first().text()).toBe(post.title)
      expect(filtered('form[role="search"] [name="q"]').attr('value')).toBe(post.title)
      expect(filtered('meta[name="robots"]').attr('content')).toBe('noindex')
      expect(filtered('link[rel="canonical"]').attr('href')).toBe(
        `${publicBaseUrl}/notes?${params}`,
      )
      const empty = load((await app.inject({ url: '/blog/notes?month=2081-12&page=100' })).body)
      expect(empty('a[rel="prev"], a[rel="next"]')).toHaveLength(0)
      expect(empty('a[href="/blog/notes?month=2081-12"]').text()).toBe('첫 페이지로 돌아가기')
      const invalid = await app.inject({ url: '/blog/notes?month=2023-13' })
      expect(invalid.statusCode).toBe(400)
      expect(load(invalid.body)('#blog-notes-data')).toHaveLength(0)
      expect(load(invalid.body)('a[href="/blog/notes"]').text()).toBe('전체 글 보기')
    } finally {
      shellFetch.mockRestore()
    }
  })

  it('serves article HTML with public content, canonical metadata and the actual shell assets', async () => {
    const shell = await readFile(path.join(workspaceRoot, 'apps/web/index.html'), 'utf8')
    const shellFetch = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(
        async () =>
          new Response(shell, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }),
      )
    try {
      const published = bundle.posts.find((post) => post.status === 'published')!
      const canonical = `${publicBaseUrl}/posts/${encodeURIComponent(published.slug)}`
      const response = await app.inject({
        url: `/blog/posts/${encodeURIComponent(published.slug)}?view=list`,
        headers: { host: 'visitor.example.test' },
      })
      expect(response.statusCode).toBe(200)
      expect(response.headers['content-type']).toContain('text/html')
      expect(response.headers['cache-control']).toBe('no-store')
      const $ = load(response.body)
      expect($('link[rel="canonical"]').attr('href')).toBe(canonical)
      expect($('html').attr('data-public-base')).toBe(publicBaseUrl)
      expect($('meta[property="og:url"]').attr('content')).toBe(canonical)
      expect($('meta[property="og:type"]').attr('content')).toBe('article')
      expect($('meta[name="twitter:title"]').attr('content')).toBe(
        `${published.title} — Bonifacio Notes`,
      )
      expect($('meta[name="description"]').attr('content')).toBe(
        published.description || published.excerpt,
      )
      expect($('#blog-article-content').text()).toBe(load(published.contentHtml).text())
      expect($('script[type="module"]').attr('src')).toBe(
        load(shell)('script[type="module"]').attr('src'),
      )
      expect(JSON.parse($('#blog-article-data').text()).post).toMatchObject({
        slug: published.slug,
      })
      expect(JSON.parse($('#blog-article-data').text()).post).not.toHaveProperty('contentHtml')
      const detail = await app.inject({
        url: `/blog/api/posts/${encodeURIComponent(published.slug)}`,
      })
      const { neighbors } = detail.json<{
        neighbors: Record<'previous' | 'next', { slug: string; title: string } | null>
      }>()
      expect(JSON.parse($('#blog-article-data').text()).neighbors).toEqual(neighbors)
      for (const direction of ['previous', 'next'] as const) {
        const neighbor = neighbors[direction]
        const link = $(`.article-neighbors a[rel="${direction === 'previous' ? 'prev' : 'next'}"]`)
        if (neighbor) {
          expect(link.attr('href')).toBe(`/blog/posts/${encodeURIComponent(neighbor.slug)}`)
          expect(link.find('span').text()).toBe(neighbor.title)
        } else expect(link).toHaveLength(0)
      }
      expect($('meta[name="robots"]')).toHaveLength(0)

      for (const status of ['draft', 'review', 'quarantined']) {
        const privatePost = bundle.posts.find((post) => post.status === status)!
        const missing = await app.inject({
          url: `/blog/posts/${encodeURIComponent(privatePost.slug)}`,
        })
        expect(missing.statusCode).toBe(404)
        expect(missing.headers['x-robots-tag']).toBe('noindex')
        const doc = load(missing.body)
        expect(doc('meta[name="robots"]').attr('content')).toBe('noindex')
        expect(doc('#blog-article-data, #blog-article-content')).toHaveLength(0)
        expect(doc('title').text()).toBe('찾을 수 없는 글 — Bonifacio Notes')
      }
      expect(
        shellFetch.mock.calls.every(([url]) => url === 'http://127.0.0.1:5176/blog/index.html'),
      ).toBe(true)
      shellFetch.mockResolvedValueOnce(new Response('temporarily unavailable', { status: 503 }))
      const unavailable = await app.inject({
        url: '/blog/posts/' + encodeURIComponent(published.slug),
      })
      expect(unavailable.statusCode).toBe(503)
      expect(unavailable.headers['retry-after']).toBe('30')
      expect(unavailable.headers['content-type']).toContain('text/html')
      expect(load(unavailable.body)('a[href="/blog/"]').text()).toBe('블로그 홈')
    } finally {
      shellFetch.mockRestore()
    }
  })

  it('supports public detail/search/category queries while hiding review and quarantined rows', async () => {
    const published = bundle.posts.find((post) => post.status === 'published')
    const review = bundle.posts.find((post) => post.status === 'review')
    const quarantined = bundle.posts.find((post) => post.status === 'quarantined')
    expect(published).toBeDefined()
    expect(review).toBeDefined()
    expect(quarantined).toBeDefined()

    const detail = await app.inject({
      method: 'GET',
      url: `/blog/api/posts/${encodeURIComponent(published?.slug ?? '')}`,
    })
    expect(detail.statusCode).toBe(200)
    expect(detail.json<{ post: { slug: string } }>().post.slug).toBe(published?.slug)

    for (const hidden of [review, quarantined]) {
      const response = await app.inject({
        method: 'GET',
        url: `/blog/api/posts/${encodeURIComponent(hidden?.slug ?? '')}`,
      })
      expect(response.statusCode).toBe(404)
      expect(response.json()).toEqual({ error: 'post_not_found' })
    }

    const search = await app.inject({
      method: 'GET',
      url: `/blog/api/posts?q=${encodeURIComponent(published?.title ?? '')}`,
    })
    expect(search.statusCode).toBe(200)
    expect(search.json<{ total: number }>().total).toBeGreaterThan(0)

    const category = await app.inject({
      method: 'GET',
      url: `/blog/api/posts?category=${encodeURIComponent(published?.category ?? '')}&limit=50`,
    })
    const categoryPayload = category.json<{ items: Array<{ category: string }> }>()
    expect(categoryPayload.items.length).toBeGreaterThan(0)
    expect(categoryPayload.items.every((item) => item.category === published?.category)).toBe(true)

    const invalid = await app.inject({ method: 'GET', url: '/blog/api/posts?limit=51' })
    expect(invalid.statusCode).toBe(400)
    expect(invalid.json()).toEqual({ error: 'invalid_query' })
  })

  it('pages public tag matches without duplicates and searches punctuation literally', async () => {
    const publicPosts = bundle.posts.filter((post) => post.status === 'published')
    const tagged = publicPosts.filter((post) =>
      post.tags.some((tag) => tag.toLowerCase() === 'java'),
    )
    expect(tagged.length).toBeGreaterThan(2)
    const slugs: string[] = []
    for (let page = 1; page <= Math.ceil(tagged.length / 2); page++) {
      const response = await app.inject({
        method: 'GET',
        url: `/blog/api/posts?tag=JAVA&limit=2&page=${page}`,
      })
      expect(response.statusCode).toBe(200)
      const payload = response.json<{ total: number; items: Array<{ slug: string }> }>()
      expect(payload.total).toBe(tagged.length)
      slugs.push(...payload.items.map((post) => post.slug))
    }
    expect(slugs.sort()).toEqual(tagged.map((post) => post.slug).sort())

    const partialTag = await app.inject({ method: 'GET', url: '/blog/api/posts?tag=jav' })
    expect(partialTag.json<{ total: number }>().total).toBe(0)
    for (const character of ['_', '%', '\\']) {
      const matches = publicPosts.filter((post) =>
        [
          post.title,
          post.description,
          post.excerpt,
          post.category,
          ...post.tags,
          post.contentRaw,
        ].some((field) => field.includes(character)),
      )
      const response = await app.inject({
        method: 'GET',
        url: `/blog/api/posts?q=${encodeURIComponent(character)}&limit=50`,
      })
      expect(response.statusCode).toBe(200)
      expect(
        response
          .json<{ items: Array<{ slug: string }> }>()
          .items.map((post) => post.slug)
          .sort(),
      ).toEqual(matches.map((post) => post.slug).sort())
    }
  })

  it('applies importer metadata changes even when source bytes are unchanged, then restores cleanly', async () => {
    const directory = await mkdtemp(path.join(tmpdir(), 'bonifacio-seed-policy-'))
    const changedBundlePath = path.join(directory, 'posts.json')
    const target = bundle.posts.find((post) => post.status === 'review')
    if (!target) throw new Error('Expected at least one review post in the audited bundle')

    const changedBundle: SeedBundle = {
      ...bundle,
      posts: bundle.posts.map((post) =>
        post.sourcePath === target.sourcePath
          ? { ...post, title: `${post.title} [reviewed]` }
          : post,
      ),
    }

    try {
      await writeFile(changedBundlePath, `${JSON.stringify(changedBundle)}\n`, 'utf8')
      const changed = await seedFromBundle(pool, changedBundlePath)
      expect(changed.changed).toBe(1)

      const stored = await pool.query<{ title: string }>(
        'SELECT title FROM posts WHERE source_path = $1',
        [target.sourcePath],
      )
      expect(stored.rows[0]?.title).toBe(`${target.title} [reviewed]`)

      const restored = await seedFromBundle(pool, bundlePath)
      expect(restored.changed).toBe(1)
      const unchanged = await seedFromBundle(pool, bundlePath)
      expect(unchanged.changed).toBe(0)
    } finally {
      await rm(directory, { recursive: true })
    }
  })

  it('keeps the quarantined source redacted in PostgreSQL without exposing the source value', async () => {
    const result = await pool.query<{
      status: string
      content_raw: string
      content_html: string
      review_reasons: string[]
    }>(
      `
        SELECT status, content_raw, content_html, review_reasons
        FROM posts
        WHERE source_path_nfc = $1
      `,
      ['Web/ㅁ http vs https.md'],
    )
    const row = result.rows[0]
    expect(row?.status).toBe('quarantined')
    expect(row?.content_raw.includes('[REDACTED BY IMPORTER]')).toBe(true)
    expect(row?.content_html.includes('[REDACTED BY IMPORTER]')).toBe(true)
    expect(row?.review_reasons).toContain('quarantined credential finding')
    const containsCredentialLikeNgrokCommand = /add-authtoken\s+[A-Za-z0-9_-]{20,}/i.test(
      row?.content_raw ?? '',
    )
    expect(containsCredentialLikeNgrokCommand).toBe(false)
  })
})
