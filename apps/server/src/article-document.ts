import { appendPageData, publicDocument } from './public-document.js'
import type { PublicArticle } from './types.js'

const publicationDate = new Intl.DateTimeFormat('ko-KR', {
  dateStyle: 'long',
  timeZone: 'Asia/Seoul',
})

export function renderArticleDocument(
  shell: string,
  base: string,
  slug: string,
  payload: PublicArticle | null,
): string {
  const post = payload?.post
  const canonical = `${base}/posts/${encodeURIComponent(post?.slug ?? slug)}`
  const title = `${post?.title ?? '찾을 수 없는 글'} — Bonifacio Notes`
  const description =
    post?.description ||
    post?.excerpt ||
    (post ? 'Bonifacio Notes의 기술 기록.' : '요청한 글을 찾을 수 없습니다.')
  const { $, main } = publicDocument(
    shell,
    base,
    canonical,
    title,
    description,
    post ? 'article' : 'website',
  )
  if (!payload || !post) {
    $('head').append('<meta name="robots" content="noindex">')
    main.append(
      '<div class="article-state"><h1>이 기록은 아직 공개되지 않았습니다.</h1><a href="/blog/notes">목록으로 돌아가기</a></div>',
    )
    return $.html()
  }

  main.append(`<article class="article-page">
    <header class="article-header"><a class="back-link" href="/blog/notes">목록으로 돌아가기</a><h1></h1><p class="article-classification"></p><p class="article-description"></p></header>
    <div id="blog-article-content" class="article-content"></div>
  </article>`)
  const article = main.find('article')
  article.find('h1').text(post.title)
  const classification = article.find('.article-classification')
  classification.append($('<span>').text(post.category))
  if (post.publishedAt) {
    classification.append(
      $('<time>')
        .attr('datetime', post.publishedAt)
        .text(publicationDate.format(new Date(post.publishedAt))),
    )
  }
  article.find('.article-description').text(description)
  // Only the public repository's sanitized HTML is inserted as markup.
  const { contentHtml, ...summary } = post
  article.find('#blog-article-content').html(contentHtml)
  const { related, neighbors } = payload
  if (neighbors.previous || neighbors.next) {
    const footer = $('<footer class="article-footer"><h2>이어 읽기</h2></footer>')
    const nav = $('<nav class="article-neighbors" aria-label="전체 기록 순서"></nav>')
    for (const direction of ['previous', 'next'] as const) {
      const neighbor = neighbors[direction]
      if (!neighbor) continue
      const previous = direction === 'previous'
      const link = $('<a>')
        .attr('href', `/blog/posts/${encodeURIComponent(neighbor.slug)}`)
        .attr('rel', previous ? 'prev' : 'next')
      link.append(
        $('<small>').text(previous ? '이전 글' : '다음 글'),
        $('<span>').text(neighbor.title),
      )
      nav.append(link)
    }
    article.append(footer.append(nav))
  }
  appendPageData($, 'blog-article-data', { post: summary, related, neighbors })
  return $.html()
}
