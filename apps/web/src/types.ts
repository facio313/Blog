export interface PostSummary {
  slug: string
  title: string
  description: string
  excerpt: string
  category: string
  tags: string[]
  readingMinutes: number
  publishedAt: string | null
}

export interface PostDetail extends PostSummary {
  contentHtml: string
  contentFormat: 'markdown' | 'html' | 'text'
  sourcePath: string
}

export interface PostsResponse {
  items: PostSummary[]
  total: number
  page: number
  limit: number
  pages: number
}

export interface InitialNotes extends PostsResponse {
  criteria: { category?: string; query?: string; tag?: string; month?: string }
}

export interface MetaResponse {
  categories: Array<{ name: string; count: number }>
  months: Array<{ month: string; count: number }>
  stats: {
    posts: number
    categories: number
    latestPublishedAt: string | null
  }
}

export interface PostResponse {
  post: PostDetail
  related: PostSummary[]
  neighbors: Record<'previous' | 'next', Pick<PostSummary, 'slug' | 'title' | 'category'> | null>
}
