import { appendPageData, publicDocument } from './public-document.js'
import type { ListPostFilters } from './repository.js'
import type { PostSummary } from './types.js'

function notesUrl(filters: ListPostFilters, page = filters.page): string {
  const params = new URLSearchParams()
  if (filters.category) params.set('category', filters.category)
  if (filters.tag) params.set('tag', filters.tag)
  if (filters.query) params.set('q', filters.query)
  if (filters.month) params.set('month', filters.month)
  if (page > 1) params.set('page', String(page))
  return `/blog/notes${params.size ? `?${params}` : ''}`
}

const koreanMonth = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Seoul',
  year: 'numeric',
  month: '2-digit',
})

export function renderNotesDocument(
  shell: string,
  base: string,
  collection?: { filters: ListPostFilters; items: PostSummary[]; total: number; pages: number },
): string {
  const filters = collection?.filters
  const title = filters?.query ? `“${filters.query}” 검색 결과` : '글 목록'
  const canonical = new URL(filters ? notesUrl(filters) : '/blog/notes', base).href
  const { $, main } = publicDocument(
    shell,
    base,
    canonical,
    `${title} — Bonifacio Notes`,
    'Bonifacio Notes의 공개 글을 최신순으로 모았습니다.',
  )
  if (!collection || filters?.query) $('head').append('<meta name="robots" content="noindex">')
  const section = $('<section id="post-index" class="article-content">').appendTo(main)
  if (!collection || !filters) {
    section.append('<h1>목록 조회 조건을 확인해 주세요.</h1><a href="/blog/notes">전체 글 보기</a>')
    return $.html()
  }
  const { page, limit, ...criteria } = filters
  appendPageData($, 'blog-notes-data', {
    criteria,
    page,
    limit,
    items: collection.items,
    total: collection.total,
    pages: collection.pages,
  })
  section.append($('<h1>').text(title))
  const form = $(
    '<form method="get" action="/blog/notes" role="search"><label>공개 글 검색 <input type="search" name="q" maxlength="120"></label> <button type="submit">검색</button></form>',
  ).appendTo(section)
  form.find('[name="q"]').attr('value', filters.query ?? '')
  const active = [filters.category, filters.tag && `#${filters.tag}`, filters.month].filter(Boolean)
  if (active.length || filters.query) {
    const selection = $('<p>').appendTo(section)
    if (active.length) selection.text(`${active.join(' · ')} · `)
    selection.append('<a href="/blog/notes">전체 글 보기</a>')
    for (const key of ['category', 'tag', 'month'] as const) {
      if (filters[key])
        form.append($('<input type="hidden">').attr('name', key).attr('value', filters[key]))
    }
  }
  if (!collection.items.length) {
    section.append(
      $('<p>').text(
        filters.page > 1 ? '이 페이지에는 기록이 없습니다.' : '조건에 맞는 기록이 없습니다.',
      ),
    )
    if (filters.page > 1)
      section.append($('<a>').attr('href', notesUrl(filters, 1)).text('첫 페이지로 돌아가기'))
    return $.html()
  }
  const list = $('<ol>')
    .attr('start', String((filters.page - 1) * filters.limit + 1))
    .appendTo(section)
  for (const post of collection.items) {
    const item = $('<li>').appendTo(list)
    item.append(
      $('<h2>').append(
        $('<a>')
          .attr('href', `/blog/posts/${encodeURIComponent(post.slug)}`)
          .text(post.title),
      ),
    )
    item.append($('<p>').text(post.description || post.excerpt))
    const info = $('<p class="article-classification">').appendTo(item)
    const filterLink = (key: 'category' | 'tag' | 'month', value: string, label: string) =>
      $('<a>')
        .attr('href', notesUrl({ ...filters, [key]: value }, 1))
        .text(label)
    info.append(filterLink('category', post.category, post.category))
    if (post.publishedAt) {
      const month = koreanMonth.format(new Date(post.publishedAt))
      info.append(filterLink('month', month, month))
    }
    for (const tag of post.tags) info.append(filterLink('tag', tag, `#${tag}`))
  }
  const nav = $('<nav class="collection-pages" aria-label="글 목록 페이지">').appendTo(section)
  if (filters.page > 1)
    nav.append(
      $('<a rel="prev">')
        .attr('href', notesUrl(filters, filters.page - 1))
        .text('이전 페이지'),
    )
  nav.append(
    $('<span aria-current="page">').text(
      `${collection.total}개 · ${filters.page} / ${collection.pages} 페이지`,
    ),
  )
  if (filters.page < collection.pages)
    nav.append(
      $('<a rel="next">')
        .attr('href', notesUrl(filters, filters.page + 1))
        .text('다음 페이지'),
    )
  return $.html()
}
