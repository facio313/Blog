// The public HTML routes accept both spellings of a collection or article URL.
export function canonicalPath(pathname: string): string {
  return pathname.replace(/\/$/, '') || '/'
}

export function collectionUrl(
  pathname: string,
  view: string | null,
  category?: string,
  filters?: URLSearchParams,
): string {
  const params = new URLSearchParams()
  if (category) params.set('category', category)
  for (const key of ['month', 'q', 'tag']) {
    const value = filters?.get(key)
    if (value) params.set(key, value)
  }
  if (view === 'list' || view === 'tiles') params.set('view', view)
  const query = params.toString()
  const reading = canonicalPath(pathname) === '/notes' || pathname.startsWith('/posts/')
  return `${reading ? '/notes' : '/'}${query ? `?${query}` : ''}${!reading && !category ? '#post-index' : ''}`
}
