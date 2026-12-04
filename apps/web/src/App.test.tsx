import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'

const summary = {
  slug: 'test-note',
  title: '테스트 기록',
  description: '검증을 위한 공개 기록입니다.',
  excerpt: '검증용 요약',
  category: 'Java',
  tags: ['test'],
  readingMinutes: 2,
  publishedAt: '2023-03-24T15:00:00.000Z',
}

const meta = {
  categories: [{ name: 'Java', count: 1 }],
  months: [
    { month: '2023-03', count: 1 },
    { month: '2022-12', count: 2 },
  ],
  stats: { posts: 1, categories: 1, latestPublishedAt: summary.publishedAt },
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function LocationProbe() {
  const location = useLocation()
  return (
    <output aria-label="current-url" data-pathname={location.pathname}>
      {location.search}
      {location.hash}
    </output>
  )
}

function installFetchMock(): ReturnType<typeof vi.fn> {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.endsWith('/blog/api/meta')) return jsonResponse(meta)
    if (url.includes('/blog/api/posts/test-note')) {
      return jsonResponse({
        post: {
          ...summary,
          contentHtml:
            '<h2 id="opening">첫 번째 절</h2><p>본문입니다.</p><h3 id="details">세부 절</h3><pre><code>const veryLongLine = "abcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyzabcdefghijklmnopqrstuvwxyz";</code></pre><table><tbody><tr><td>넓은 표</td><td>두 번째 열</td></tr></tbody></table>',
          contentFormat: 'markdown',
          sourcePath: 'Java/test.md',
        },
        related: [],
      })
    }
    if (url.includes('/blog/api/posts/plain-note')) {
      return jsonResponse({
        post: {
          ...summary,
          slug: 'plain-note',
          title: '목차 없는 기록',
          contentHtml: '<h2 id="only">유일한 절</h2><p>짧은 본문입니다.</p>',
          contentFormat: 'markdown',
          sourcePath: 'Java/plain.md',
        },
        related: [],
      })
    }
    if (url.includes('/blog/api/posts')) {
      return jsonResponse({ items: [summary], total: 1, page: 1, limit: 50, pages: 1 })
    }
    return jsonResponse({ error: 'not_found' }, 404)
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Bonifacio Notes app', () => {
  it('loads the writing route on demand and can return to public notes', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/write']}>
        <App />
      </MemoryRouter>,
    )
    await act(async () => vi.dynamicImportSettled())
    expect(
      await screen.findByRole('heading', { name: '작업실을 열지 못했습니다.' }),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: '공개 기록으로 돌아가기' }))
    expect(await screen.findByRole('link', { name: /테스트 기록/ })).toBeInTheDocument()
  })

  it('loads the database-backed index and category counts', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('link', { name: /테스트 기록/ })).toBeInTheDocument()
    expect(document.querySelector('.post-tiles')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '타일 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute(
      'href',
      '/blog/?category=Java',
    )
    expect(screen.getByRole('link', { name: 'All notes' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: '검색 열기' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '글쓰기' })).toHaveAttribute('href', '/blog/write')
    const portfolioLink = screen.getByRole('link', { name: '← Bonifacio' })
    expect(portfolioLink).toHaveAttribute('href', 'https://bonifacio.work/')
    expect(portfolioLink).not.toHaveAttribute('target')
    expect(screen.getByText('1 public notes')).toBeInTheDocument()
  })

  it('switches between list and tiles and retains the selected view when filtering', async () => {
    const fetchMock = installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/#post-index']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )

    await screen.findByRole('link', { name: /테스트 기록/ })
    const intro = document.querySelector('.home-intro')
    const panorama = document.querySelector('.panorama-title')
    expect(document.querySelector('.post-tiles')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '목록 보기' }))
    expect(screen.getByLabelText('current-url')).toHaveTextContent('?view=list#post-index')
    expect(screen.getByRole('button', { name: '목록 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() => expect(document.querySelector('.post-rows')).toBeInTheDocument())
    const category = screen.getByRole('link', { name: 'Java 01' })
    expect(category).toHaveAttribute('href', '/blog/?category=Java&view=list')
    const categoryNav = category.closest('nav')
    expect(screen.getByRole('heading', { name: 'collection.' })).toBeInTheDocument()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    vi.mocked(window.scrollTo).mockClear()
    fireEvent.click(category)
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('category=Java'),
        expect.any(Object),
      ),
    )
    expect(screen.getByRole('button', { name: '목록 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await waitFor(() => expect(document.querySelector('.post-rows')).toBeInTheDocument())
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Java 01' })).toBe(category)
    expect(screen.getByRole('heading', { name: 'Java' })).toBe(category.querySelector('span'))
    expect(screen.queryByRole('heading', { name: 'collection.' })).not.toBeInTheDocument()
    expect(category.closest('nav')).toBe(categoryNav)
    expect(screen.getByRole('link', { name: /테스트 기록/ })).toHaveAttribute(
      'href',
      '/blog/posts/test-note?view=list',
    )
    fireEvent.click(screen.getByRole('button', { name: '타일 보기' }))
    await waitFor(() => expect(document.querySelector('.post-tiles')).toBeInTheDocument())
    expect(screen.getByLabelText('current-url')).toHaveAttribute('data-pathname', '/')
    expect(screen.getByLabelText('current-url')).toHaveTextContent('?category=Java')
    expect(screen.getByLabelText('current-url').textContent).not.toContain('#')
    expect(screen.getByRole('link', { name: 'All notes' })).toHaveAttribute('href', '/blog/')
    expect(document.querySelector('.home-intro')).toBe(intro)
    expect(intro).toHaveAttribute('aria-hidden', 'false')
    expect(intro).not.toHaveAttribute('inert')
    expect(document.querySelector('.panorama-title')).toBe(panorama)
    expect(panorama).toHaveAttribute('data-section', 'notes')
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute('aria-current', 'page')

    fireEvent.click(screen.getByRole('link', { name: 'All notes' }))
    await screen.findByRole('heading', { name: 'collection.' })
    await waitFor(() => expect(document.querySelector('.post-tiles')).toBeInTheDocument())
    expect(screen.getByRole('link', { name: 'Java 01' })).toBe(category)
    expect(category).not.toHaveAttribute('aria-current')
    expect(screen.queryByRole('heading', { name: 'Java' })).not.toBeInTheDocument()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(window.scrollTo).not.toHaveBeenCalled()
  })

  it.each(['tiles', 'list'])('restores %s mode from a shared URL', async (view) => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={[`/blog/?view=${view}&category=Java`]}>
        <App />
      </MemoryRouter>,
    )
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(
      document.querySelector(view === 'tiles' ? '.post-tiles' : '.post-rows'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: view === 'tiles' ? '타일 보기' : '목록 보기' }),
    ).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('link', { name: 'All notes' })).toHaveAttribute(
      'href',
      `/blog/?view=${view}`,
    )
  })

  it('opens search with the slash shortcut, queries the API, and closes with Escape', async () => {
    const fetchMock = installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
        <App />
      </MemoryRouter>,
    )

    fireEvent.keyDown(window, { key: '/' })
    const input = await screen.findByRole('textbox', { name: '무엇을 다시 찾고 있나요?' })
    fireEvent.change(input, { target: { value: 'Java' } })

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining('q=Java'),
        expect.objectContaining({ headers: { Accept: 'application/json' } }),
      )
    })
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(screen.getByRole('button', { name: '검색 열기' })).toHaveFocus())
  })

  it('opens a shareable full search and follows the next page beyond the preview', async () => {
    const fetchMock = installFetchMock()
    const originalFetch = fetchMock.getMockImplementation()!
    const items = Array.from({ length: 13 }, (_, i) => ({
      ...summary,
      slug: `match-${i + 1}`,
      title: `검색 글 ${i + 1}번`,
    }))
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.pathname !== '/blog/api/posts' || !url.searchParams.has('q'))
        return originalFetch(input)
      const page = Number(url.searchParams.get('page') || 1)
      const limit = Number(url.searchParams.get('limit'))
      return Promise.resolve(
        jsonResponse({
          items: items.slice((page - 1) * limit, page * limit),
          total: items.length,
          page,
          limit,
          pages: Math.ceil(items.length / limit),
        }),
      )
    })
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/?view=list']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '검색 열기' }))
    const input = await screen.findByRole('textbox')
    fireEvent.change(input, { target: { value: 'Git & 태그' } })
    expect(await screen.findByText('검색 결과 13개 · 최근 6개')).toBeInTheDocument()
    fireEvent.submit(input.closest('form')!)
    await screen.findByRole('link', { name: /검색 글 12번/ })
    expect(screen.getByLabelText('current-url')).toHaveAttribute('data-pathname', '/notes')
    expect(screen.getByRole('button', { name: '목록 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('link', { name: /검색 글 13번/ })).not.toBeInTheDocument()
    await waitFor(() => expect(document.getElementById('post-index')).toHaveFocus())
    const next = screen.getByRole('link', { name: '다음 페이지' })
    const url = new URL(next.getAttribute('href')!, 'http://localhost')
    expect(url.searchParams.get('q')).toBe('Git & 태그')
    expect(url.searchParams.get('page')).toBe('2')
    expect(url.searchParams.get('view')).toBe('list')
    fireEvent.click(next)
    const finalArticle = await screen.findByRole('link', { name: /검색 글 13번/ })
    expect(finalArticle.querySelector('.post-index-number')).toHaveTextContent('13')
    expect(screen.getByText('2 / 2 페이지')).toHaveAttribute('aria-current', 'page')
    expect(screen.queryByRole('link', { name: '다음 페이지' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('link', { name: '이전 페이지' }))
    await screen.findByRole('link', { name: /검색 글 12번/ })
    expect(screen.queryByRole('link', { name: '이전 페이지' })).not.toBeInTheDocument()
  })

  it('restores the monthly archive, retains other filters, and starts a changed month on page one', async () => {
    const fetchMock = installFetchMock()
    render(
      <MemoryRouter
        basename="/blog/"
        initialEntries={['/blog/notes?category=Java&tag=test&q=map&view=list&month=2022-12&page=2']}
      >
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )
    const archive = await screen.findByRole('combobox', { name: '발행 월' })
    expect(archive).toHaveValue('2022-12')
    await screen.findByRole('option', { name: '2023년 3월 (1)' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/blog/api/posts?limit=12&q=map&category=Java&tag=test&month=2022-12&page=2',
      expect.any(Object),
    )
    fireEvent.change(archive, { target: { value: '2023-03' } })
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/blog/api/posts?limit=12&q=map&category=Java&tag=test&month=2023-03',
        expect.any(Object),
      ),
    )
    expect(screen.getByLabelText('current-url').textContent).toBe(
      '?category=Java&tag=test&q=map&view=list&month=2023-03',
    )
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute(
      'href',
      '/blog/notes?category=Java&month=2023-03&q=map&tag=test&view=list',
    )
    fireEvent.change(archive, { target: { value: '' } })
    await waitFor(() =>
      expect(screen.getByLabelText('current-url').textContent).toBe(
        '?category=Java&tag=test&q=map&view=list',
      ),
    )
  })

  it('restores a combined tag, search and page from a URL and recovers an empty page', async () => {
    const fetchMock = installFetchMock()
    const originalFetch = fetchMock.getMockImplementation()!
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = new URL(String(input), 'http://localhost')
      if (url.searchParams.get('page') !== '9') return originalFetch(input)
      return Promise.resolve(jsonResponse({ items: [], total: 1, limit: 12, page: 9, pages: 1 }))
    })
    render(
      <MemoryRouter
        basename="/blog/"
        initialEntries={['/blog/notes?tag=C%2B%2B&q=map&view=list&page=9']}
      >
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )
    const first = await screen.findByRole('link', { name: '첫 페이지로 돌아가기' })
    expect(fetchMock).toHaveBeenCalledWith(
      '/blog/api/posts?limit=12&q=map&tag=C%2B%2B&page=9',
      expect.any(Object),
    )
    expect(first).toHaveAttribute('href', '/blog/notes?tag=C%2B%2B&q=map&view=list#post-index')
    fireEvent.click(first)
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(screen.getByRole('link', { name: '태그 해제' })).toHaveAttribute(
      'href',
      '/blog/notes?q=map&view=list#post-index',
    )
    expect(screen.getByRole('link', { name: '검색 해제' })).toHaveAttribute(
      'href',
      '/blog/notes?tag=C%2B%2B&view=list#post-index',
    )
  })

  it('distinguishes a failed search from no matches and allows an in-place retry', async () => {
    const fetchMock = installFetchMock()
    const originalFetch = fetchMock.getMockImplementation()!
    let failed = false
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      if (!failed && String(input).includes('q=Java')) {
        failed = true
        return Promise.resolve(jsonResponse({}, 503))
      }
      return originalFetch(input)
    })
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
        <App />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: '검색 열기' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Java' } })
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      '검색 결과를 불러오지 못했습니다.',
    )
    expect(within(dialog).queryByText(/일치하는 기록이 없습니다/)).not.toBeInTheDocument()
    fireEvent.click(within(dialog).getByRole('button', { name: '다시 시도하기' }))
    expect(await within(dialog).findByRole('link', { name: /테스트 기록/ })).toBeInTheDocument()
    expect(within(dialog).getByRole('textbox')).toHaveValue('Java')
  })

  it('returns focus to the hero search control after the dialog exit finishes', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
        <App />
      </MemoryRouter>,
    )

    const trigger = screen.getByRole('button', { name: 'search 다시 찾기' })
    trigger.focus()
    fireEvent.click(trigger)
    const input = await screen.findByRole('textbox', { name: '무엇을 다시 찾고 있나요?' })
    expect(input).toHaveFocus()
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() => expect(trigger).toHaveFocus())
  })

  it('renders a sanitized article route with its own share title and canonical address', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/posts/test-note']}>
        <App />
      </MemoryRouter>,
    )

    const masthead = document.querySelector('.article-masthead')
    expect(masthead?.querySelector('.hero-title')).toHaveTextContent('notes.')
    expect(masthead?.querySelector('.hero-subtitle')).toHaveTextContent('in motion')
    expect(masthead?.querySelector('.panorama-title')).toHaveAttribute('data-section', 'motion')
    const articleTitle = await screen.findByRole('heading', { name: '테스트 기록' })
    expect(articleTitle).toBeInTheDocument()
    expect(document.querySelector('.article-masthead')).toBe(masthead)
    expect(document.querySelector('.article-masthead h1')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Java' })).not.toBeInTheDocument()
    const categoryNav = document.querySelector('.article-category-nav')
    expect(masthead?.nextElementSibling).toBe(categoryNav)
    expect(categoryNav?.compareDocumentPosition(articleTitle)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute(
      'href',
      '/blog/notes?category=Java',
    )
    expect(screen.getByRole('heading', { name: '첫 번째 절' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute('aria-current', 'page')
    const desktopToc = screen.getByRole('complementary', { name: '이 글의 목차' })
    expect(within(desktopToc).getByRole('link', { name: '첫 번째 절' })).toHaveAttribute(
      'href',
      '#opening',
    )
    const mobileToc = screen.getByText('이 글의 목차').closest('details')
    expect(mobileToc).not.toHaveAttribute('open')
    expect(mobileToc).toHaveTextContent('2 sections')
    expect(document.querySelector('.article-content pre')).toBeInTheDocument()
    expect(document.querySelector('.article-content table')).toBeInTheDocument()
    expect(document.title).toBe('테스트 기록 — Bonifacio Notes')
    expect(document.querySelector('meta[property="og:url"]')).toHaveAttribute(
      'content',
      `${location.origin}/blog/posts/test-note`,
    )
    expect(document.querySelector('meta[property="og:image"]')).toHaveAttribute(
      'content',
      `${location.origin}/blog/og.png`,
    )
    expect(screen.getByRole('link', { name: '#test' })).toHaveAttribute(
      'href',
      '/blog/notes?tag=test',
    )
  })

  it('copies the permanent article address without list options and offers selectable text when clipboard access fails', async () => {
    installFetchMock()
    const writeText = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    try {
      render(
        <MemoryRouter
          basename="/blog/"
          initialEntries={['/blog/posts/test-note?view=list#details']}
        >
          <App />
        </MemoryRouter>,
      )
      const button = await screen.findByRole('button', { name: '글 주소 복사' })
      fireEvent.click(button)
      expect(await screen.findByText('복사했습니다.')).toBeInTheDocument()
      const url = `${location.origin}/blog/posts/test-note`
      expect(writeText).toHaveBeenCalledWith(url)
      fireEvent.click(button)
      const field = await screen.findByRole('textbox', { name: '공유할 글 주소' })
      expect(field).toHaveValue(url)
      expect(field).toHaveFocus()
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
  })

  it('restores an encoded section link when the fetched article has mounted', async () => {
    installFetchMock()
    const heading = '2-단계'
    const html = `<h1 id="start">시작</h1><h4 id="${heading}">2단계</h4><p>본문</p>`
    const fetcher = vi.mocked(fetch)
    const previous = fetcher.getMockImplementation()!
    fetcher.mockImplementation(async (url, init) =>
      String(url).includes('/posts/test-note')
        ? jsonResponse({
            post: {
              ...summary,
              contentHtml: html,
              contentFormat: 'markdown',
              sourcePath: 'test.md',
            },
            related: [],
          })
        : previous(url, init),
    )
    render(
      <MemoryRouter
        basename="/blog/"
        initialEntries={[`/blog/posts/test-note#${encodeURIComponent(heading)}`]}
      >
        <App />
      </MemoryRouter>,
    )
    const target = await screen.findByRole('heading', { name: '2단계' })
    const toc = screen.getByRole('complementary', { name: '이 글의 목차' })
    expect(within(toc).getByRole('link', { name: '시작' })).toHaveAttribute('href', '#start')
    expect(within(toc).getByRole('link', { name: '2단계' }).parentElement).toHaveClass(
      'is-subheading',
    )
    await waitFor(() =>
      expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts).toContain(target),
    )
  })

  it('uses the matching initial collection once, fetching new results for navigation and browser back', async () => {
    const fetcher = installFetchMock()
    const requests = () => fetcher.mock.calls.filter(([url]) => String(url).includes('/api/posts?'))
    const initialNotes = {
      criteria: { category: 'Java', tag: 'test', query: 'map', month: '2023-03' },
      items: [{ ...summary, title: '첫 목록의 기록' }],
      page: 2,
      pages: 3,
      limit: 12,
      total: 35,
    }
    function BackButton() {
      const navigate = useNavigate()
      return <button onClick={() => void navigate(-1)}>테스트 뒤로 가기</button>
    }
    render(
      <MemoryRouter
        basename="/blog/"
        initialEntries={[
          '/blog/notes/?page=02&q=%20map%20&month=2023-03&category=%20Java%20&tag=test&view=list',
        ]}
      >
        <App initialNotes={initialNotes} />
        <BackButton />
      </MemoryRouter>,
    )
    expect(screen.getByRole('link', { name: /첫 목록의 기록/ })).toBeInTheDocument()
    expect(document.querySelector('.article-category-nav')).toBeInTheDocument()
    expect(document.querySelector('link[rel="canonical"]')).toHaveAttribute(
      'href',
      `${location.origin}/blog/notes?category=Java&tag=test&q=map&month=2023-03&page=2`,
    )
    expect(requests()).toHaveLength(0)
    fireEvent.click(screen.getByRole('link', { name: '다음 페이지' }))
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(requests()).toHaveLength(1)
    expect(String(requests()[0]?.[0])).toContain('page=3')
    fireEvent.click(screen.getByRole('button', { name: '테스트 뒤로 가기' }))
    await waitFor(() => expect(requests()).toHaveLength(2))
    expect(String(requests()[1]?.[0])).toContain('page=2')
    expect(await screen.findByRole('link', { name: /테스트 기록/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /첫 목록의 기록/ })).not.toBeInTheDocument()
  })

  it('fetches a collection when the snapshot describes a different filter', async () => {
    const fetcher = installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/notes?tag=current']}>
        <App
          initialNotes={{
            criteria: { tag: 'other' },
            items: [],
            page: 1,
            pages: 1,
            limit: 12,
            total: 0,
          }}
        />
      </MemoryRouter>,
    )
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(fetcher).toHaveBeenCalledWith('/blog/api/posts?limit=12&tag=current', expect.anything())
  })

  it('uses the initial public HTML for the first visit and fetches fresh content after returning', async () => {
    const fetcher = installFetchMock()
    const initialArticle = {
      post: {
        ...summary,
        title: '첫 응답 제목',
        contentHtml: '<p>첫 응답 본문</p>',
        contentFormat: 'markdown' as const,
        sourcePath: 'test.md',
      },
      related: [],
      neighbors: {
        previous: null,
        next: { slug: 'plain-note', title: '다음 공개 기록', category: 'Java' },
      },
    }
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/posts/test-note']}>
        <App initialArticle={initialArticle} />
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: '첫 응답 제목' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '다음 글 다음 공개 기록' })).toHaveAttribute(
      'href',
      '/blog/posts/plain-note',
    )
    expect(fetcher).not.toHaveBeenCalledWith(
      expect.stringContaining('/posts/test-note'),
      expect.anything(),
    )
    fireEvent.click(screen.getByRole('link', { name: 'Index' }))
    fireEvent.click(await screen.findByRole('link', { name: /테스트 기록/ }))
    expect(await screen.findByRole('heading', { name: '테스트 기록' })).toBeInTheDocument()
  })

  it('moves to an adjacent article and returns to the originating filtered collection', async () => {
    const fetcher = installFetchMock()
    const original = fetcher.getMockImplementation()!
    fetcher.mockImplementation(async (input: RequestInfo | URL) => {
      const response = await original(input)
      if (!String(input).includes('/posts/test-note')) return response
      return jsonResponse({
        ...(await response.json()),
        neighbors: {
          previous: null,
          next: { slug: 'plain-note', title: '목차 없는 기록', category: 'Java' },
        },
      })
    })
    const returnTo = '/notes?tag=test&view=list&page=2#post-index'
    render(
      <MemoryRouter
        basename="/blog/"
        initialEntries={[
          { pathname: '/blog/posts/test-note', search: '?view=list', state: { returnTo } },
        ]}
      >
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )
    const next = await screen.findByRole('link', { name: '다음 글 목차 없는 기록' })
    expect(next).toHaveAttribute('rel', 'next')
    expect(next).toHaveAttribute('href', '/blog/posts/plain-note?view=list')
    fireEvent.click(next)
    await screen.findByRole('heading', { name: '목차 없는 기록' })
    const back = screen.getByRole('link', { name: 'Index' })
    expect(back).toHaveAttribute('href', `/blog${returnTo}`)
    fireEvent.click(back)
    await screen.findByRole('link', { name: '태그 해제' })
    expect(screen.getByLabelText('current-url')).toHaveTextContent(
      '?tag=test&view=list&page=2#post-index',
    )
  })

  it('keeps the reading frame while browsing categories, switching views, and reopening a post', async () => {
    const fetchMock = installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/posts/test-note']}>
        <App />
        <LocationProbe />
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: '테스트 기록' })
    const panorama = document.querySelector('.panorama-title')
    const categoryNav = document.querySelector('.article-category-nav')
    vi.mocked(window.scrollTo).mockClear()
    vi.mocked(Element.prototype.scrollIntoView).mockClear()
    fireEvent.click(screen.getByRole('link', { name: 'Java 01' }))
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(screen.getByLabelText('current-url')).toHaveAttribute('data-pathname', '/notes')
    expect(screen.getByLabelText('current-url')).toHaveTextContent('?category=Java')
    expect(document.querySelector('.panorama-title')).toBe(panorama)
    expect(panorama).toHaveAttribute('data-section', 'motion')
    expect(document.querySelector('.article-category-nav')).toBe(categoryNav)
    expect(document.querySelector('.home-intro')).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.post-tiles')).toBeInTheDocument()
    expect(window.scrollTo).not.toHaveBeenCalled()
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled()
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('category=Java'),
      expect.any(Object),
    )

    fireEvent.click(screen.getByRole('button', { name: '목록 보기' }))
    await waitFor(() => expect(document.querySelector('.post-rows')).toBeInTheDocument())
    expect(screen.getByLabelText('current-url')).toHaveTextContent('?category=Java&view=list')
    const articleLink = await screen.findByRole('link', { name: /테스트 기록/ })
    expect(articleLink).toHaveAttribute('href', '/blog/posts/test-note?view=list')
    fireEvent.click(articleLink)
    await screen.findByRole('heading', { name: '테스트 기록' })
    expect(document.querySelector('.article-category-nav')).toBe(categoryNav)
    expect(document.querySelector('.panorama-title')).toBe(panorama)
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute(
      'href',
      '/blog/notes?category=Java&view=list',
    )
    fireEvent.click(screen.getByRole('link', { name: 'Index' }))
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(screen.getByLabelText('current-url')).toHaveAttribute('data-pathname', '/notes')
    expect(document.querySelector('.post-rows')).toBeInTheDocument()
    expect(document.querySelector('.home-intro')).toHaveAttribute('aria-hidden', 'true')

    vi.stubGlobal('pageYOffset', 420)
    vi.mocked(window.scrollTo).mockClear()
    fireEvent.click(screen.getByRole('link', { name: 'All notes' }))
    await waitFor(() =>
      expect(document.querySelector('.home-intro')).toHaveAttribute('aria-hidden', 'false'),
    )
    await screen.findByRole('link', { name: 'All notes' })
    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(screen.getByLabelText('current-url')).toHaveAttribute('data-pathname', '/')
    expect(screen.getByLabelText('current-url')).toHaveTextContent('?view=list')
    expect(document.querySelector('.panorama-title')).toBe(panorama)
    expect(panorama).toHaveAttribute('data-section', 'notes')
    expect(document.querySelector('.post-rows')).toBeInTheDocument()
    // Framer Motion can restore the current offset while measuring the expanding intro.
    for (const call of vi.mocked(window.scrollTo).mock.calls) {
      expect(call).toEqual([0, 420])
    }
    expect(screen.getByRole('heading', { name: 'collection.' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'All notes' })).toHaveAttribute('aria-current', 'page')
  })

  it('keeps the selected category promoted while a different article is loading', async () => {
    const fetchMock = installFetchMock()
    const originalFetch = fetchMock.getMockImplementation()!
    const gitSummary = { ...summary, slug: 'git-note', title: 'Git 기록', category: 'Git' }
    let resolvePost!: (response: Response) => void
    const pendingPost = new Promise<Response>((resolve) => {
      resolvePost = resolve
    })
    fetchMock.mockImplementation((input: RequestInfo | URL) => {
      const url = String(input)
      if (url.endsWith('/blog/api/meta')) {
        return Promise.resolve(
          jsonResponse({
            ...meta,
            categories: [...meta.categories, { name: 'Git', count: 1 }],
          }),
        )
      }
      if (url.includes('/blog/api/posts/git-note')) return pendingPost
      if (url.includes('category=Git')) {
        return Promise.resolve(
          jsonResponse({ items: [gitSummary], total: 1, page: 1, limit: 50, pages: 1 }),
        )
      }
      return originalFetch(input)
    })
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/posts/test-note']}>
        <App />
      </MemoryRouter>,
    )

    await screen.findByRole('heading', { name: '테스트 기록' })
    const category = screen.getByRole('link', { name: 'Git 01' })
    const categoryNav = category.closest('nav')
    fireEvent.click(category)
    const articleLink = await screen.findByRole('link', { name: /Git 기록/ })
    expect(category).toHaveClass('is-promoted')

    fireEvent.click(articleLink)
    expect(screen.getByRole('link', { name: 'Git 01' })).toBe(category)
    expect(category).toHaveAttribute('aria-current', 'page')
    expect(category).toHaveClass('is-promoted')
    await screen.findByRole('heading', { name: '기록을 펼치는 중…' })
    expect(category).toHaveClass('is-promoted')
    expect(screen.queryByRole('heading', { name: 'collection.' })).not.toBeInTheDocument()

    await act(async () => {
      resolvePost(
        jsonResponse({
          post: {
            ...gitSummary,
            contentHtml: '<p>Git 본문</p>',
            contentFormat: 'markdown',
            sourcePath: 'Git/test.md',
          },
          related: [],
        }),
      )
    })
    await screen.findByRole('heading', { name: 'Git 기록' })
    expect(screen.getByRole('link', { name: 'Git 01' })).toBe(category)
    expect(category.closest('nav')).toBe(categoryNav)
    expect(category).toHaveClass('is-promoted')
    expect(category).toHaveAttribute('aria-current', 'page')
  })

  it('opens a reading collection directly with its category and list preference', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/notes?category=Java&view=list']}>
        <App />
      </MemoryRouter>,
    )

    await screen.findByRole('link', { name: /테스트 기록/ })
    expect(document.querySelector('.panorama-title')).toHaveAttribute('data-section', 'motion')
    expect(document.querySelector('.home-intro')).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.post-rows')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Java 01' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: '목록 보기' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('slides the same ordered panorama between home and an article without remounting it', async () => {
    installFetchMock()
    const offset = vi
      .spyOn(HTMLElement.prototype, 'offsetLeft', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('hero-subtitle')) return 240
        return this.classList.contains('hero-title-tail') ? 160 : 0
      })
    const width = vi
      .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('hero-subtitle')) return 200
        return this.classList.contains('hero-title-tail') ? 40 : 0
      })
    const viewport = vi
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        return this.classList.contains('hero-copy') ? 300 : 0
      })

    try {
      render(
        <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
          <App />
        </MemoryRouter>,
      )

      const articleLink = await screen.findByRole('link', { name: /테스트 기록/ })
      const track = document.querySelector<HTMLElement>('.panorama-title')!
      const intro = document.querySelector<HTMLElement>('.home-intro')!
      const hero = document.querySelector<HTMLElement>('.hero')!
      const labels = [...track.children]
      expect(labels.map((label) => label.textContent)).toEqual(['notes.', 'in motion'])
      expect(screen.getByRole('heading', { name: 'notes. in motion' })).toBe(track)
      expect(intro).not.toHaveAttribute('inert')

      fireEvent.click(articleLink)
      await screen.findByRole('heading', { name: '테스트 기록' })
      expect(document.querySelector('.panorama-title')).toBe(track)
      expect([...track.children]).toEqual(labels)
      expect(track).not.toHaveAttribute('role', 'heading')
      expect(document.querySelector('.home-intro')).toBe(intro)
      expect(document.querySelector('.hero')).toBe(hero)
      expect(intro).toHaveAttribute('aria-hidden', 'true')
      expect(intro).toHaveAttribute('inert')
      expect(screen.queryByRole('button', { name: 'search 다시 찾기' })).not.toBeInTheDocument()
      await waitFor(() => expect(hero.style.transform).toBe('translateY(-100%)'))
      expect(intro).toHaveStyle({ height: '0px' })
      await waitFor(() => expect(track.style.transform).toBe('translateX(-180px)'))

      fireEvent.click(screen.getByRole('button', { name: 'Index' }))
      const dialog = await screen.findByRole('dialog', { name: '모바일 블로그 인덱스' })
      expect(within(dialog).getByRole('link', { name: 'Java 01' })).toHaveAttribute(
        'aria-current',
        'page',
      )
      fireEvent.click(screen.getByRole('button', { name: '인덱스 닫기' }))
      await waitFor(() => expect(dialog).not.toBeInTheDocument())

      fireEvent.click(screen.getByRole('link', { name: 'All notes' }))
      await screen.findByRole('link', { name: /테스트 기록/ })
      expect(document.querySelector('.panorama-title')).toBe(track)
      expect([...track.children]).toEqual(labels)
      expect(screen.getByRole('heading', { name: 'notes. in motion' })).toBe(track)
      expect(document.querySelector('.hero')).toBe(hero)
      expect(intro).toHaveAttribute('aria-hidden', 'false')
      expect(intro).not.toHaveAttribute('inert')
      expect(screen.getByRole('button', { name: 'search 다시 찾기' })).toBeInTheDocument()
      await waitFor(() => expect(hero.style.transform).toBe('none'))
      expect(intro).toHaveStyle({ height: 'auto' })
      await waitFor(() => expect(track.style.transform).toBe('none'))
    } finally {
      offset.mockRestore()
      width.mockRestore()
      viewport.mockRestore()
    }
  })

  it('does not render a mobile disclosure for an article without a useful table of contents', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/posts/plain-note']}>
        <App />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: '목차 없는 기록' })).toBeInTheDocument()
    const emptyAside = document.querySelector('.article-aside.empty')
    expect(emptyAside).toHaveAttribute('aria-hidden', 'true')
    expect(document.querySelector('.article-toc-mobile')).not.toBeInTheDocument()
  })

  it('opens and closes the accessible mobile index', async () => {
    installFetchMock()
    render(
      <MemoryRouter basename="/blog/" initialEntries={['/blog/']}>
        <App />
      </MemoryRouter>,
    )

    const trigger = screen.getByRole('button', { name: 'Index' })
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(trigger)
    const dialog = await screen.findByRole('dialog', { name: '모바일 블로그 인덱스' })
    expect(dialog).toHaveAttribute('open')
    expect(trigger).toHaveAttribute('aria-expanded', 'true')
    expect(within(dialog).getByRole('link', { name: 'All notes' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(dialog).getByRole('link', { name: 'Java 01' })).toBeInTheDocument()

    fireEvent.keyDown(window, { key: '/' })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '인덱스 닫기' }))
    await waitFor(() => expect(dialog).not.toBeInTheDocument())
    expect(trigger).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(trigger).toHaveFocus())
  })
})
