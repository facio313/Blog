import { load, type CheerioAPI } from 'cheerio'

export async function fetchWebShell(url: string): Promise<string> {
  // Fetch only the configured web service. No visitor headers or cookies go upstream.
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(3000) })
  if (!response.ok || !response.headers.get('content-type')?.startsWith('text/html')) {
    throw new Error('Blog HTML shell unavailable')
  }
  return response.text()
}

export function appendPageData($: CheerioAPI, id: string, payload: object): void {
  const json = JSON.stringify(payload).replaceAll('<', '\\u003c')
  $('body').append($('<script type="application/json">').attr('id', id).text(json))
}

export function publicDocument(
  shell: string,
  base: string,
  canonical: string,
  title: string,
  description: string,
  type: 'article' | 'website' = 'website',
) {
  const $ = load(shell)
  const root = $('#root')
  if (root.length !== 1) throw new Error('Blog HTML shell is missing its root')
  $('html').attr('data-public-base', base)
  $('title').text(title)
  $('link[rel="canonical"]').attr('href', canonical)
  $('meta[property="og:url"]').attr('content', canonical)
  $('meta[property="og:type"]').attr('content', type)
  $('meta[property="og:title"], meta[name="twitter:title"]').attr('content', title)
  $(
    'meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]',
  ).attr('content', description)
  $('meta[property="og:image"], meta[name="twitter:image"]').attr('content', `${base}/og.png`)

  root.html(`<main id="main-content" class="site-shell">
    <header class="site-header"><a class="wordmark" href="/blog/">Bonifacio Notes</a></header>
  </main>`)
  const main = root.find('main')
  return { $, main }
}
