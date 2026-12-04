import type { PostSummary } from './types.js'

const xmlDeclaration = '<?xml version="1.0" encoding="UTF-8"?>'

function xmlText(value: string): string {
  return (
    value
      // XML 1.0 cannot represent these characters, even as numeric entities.
      .replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;')
  )
}

function postUrl(publicBaseUrl: string, slug: string): string {
  return `${publicBaseUrl}/posts/${encodeURIComponent(slug)}`
}

export function renderFeed(publicBaseUrl: string, posts: PostSummary[]): string {
  const items = posts.map((post) => {
    const link = xmlText(postUrl(publicBaseUrl, post.slug))
    // RSS readers interpret descriptions as HTML. Keep technical examples literal there too.
    const descriptionHtml = xmlText(post.description || post.excerpt)
    return `<item>
      <title>${xmlText(post.title)}</title>
      <link>${link}</link>
      <guid isPermaLink="true">${link}</guid>
      <description>${xmlText(descriptionHtml)}</description>
      <category>${xmlText(post.category)}</category>
      ${post.publishedAt ? `<pubDate>${new Date(post.publishedAt).toUTCString()}</pubDate>` : ''}
    </item>`
  })
  return `${xmlDeclaration}
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Bonifacio Notes</title>
    <link>${xmlText(publicBaseUrl)}/</link>
    <atom:link href="${xmlText(publicBaseUrl)}/feed.xml" rel="self" type="application/rss+xml" />
    <description>Bonifacio의 기술 블로그에 새로 발행한 글</description>
    <language>ko</language>
    ${items.join('\n    ')}
  </channel>
</rss>`
}

export function renderSitemap(publicBaseUrl: string, slugs: string[]): string {
  const urls = [`${publicBaseUrl}/`, ...slugs.map((slug) => postUrl(publicBaseUrl, slug))]
  return `${xmlDeclaration}
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  ${urls.map((url) => `<url><loc>${xmlText(url)}</loc></url>`).join('\n  ')}
</urlset>`
}
