import { load } from 'cheerio'
import { expect, it } from 'vitest'
import { renderFeed } from '../src/syndication.js'
import type { PostSummary } from '../src/types.js'

it('preserves literal markup in summaries, Unicode URLs and date-free legacy articles', () => {
  const post: PostSummary = {
    slug: '한글-글',
    title: 'XML & JSON\u0001',
    description: '',
    excerpt: '<button> & <a> 비교',
    category: 'Web',
    tags: [],
    readingMinutes: 1,
    publishedAt: null,
  }
  const rssText = renderFeed('https://notes.example.test/blog', [post])
  const rss = load(rssText, { xml: true })
  expect(rss('item > title').text()).toBe('XML & JSON')
  expect(rssText).not.toContain('\u0001')
  const html = load(rss('item > description').text(), null, false)
  expect(html.root().text()).toBe(post.excerpt)
  expect(html('button, a')).toHaveLength(0)
  expect(rss('item > pubDate')).toHaveLength(0)
  expect(rss('item > link').text()).toBe(
    `https://notes.example.test/blog/posts/${encodeURIComponent(post.slug)}`,
  )
})
