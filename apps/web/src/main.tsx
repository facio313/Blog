import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import App from './App'
import type { InitialNotes, PostResponse } from './types'
import '@fontsource-variable/manrope'
import '@fontsource/dm-mono/300.css'
import '@fontsource/dm-mono/400.css'
import '@fontsource/dm-mono/500.css'
import './styles.css'

// Read each server snapshot once, before React replaces the document contents.
function readPageData<T>(id: string): T | null {
  const data = document.querySelector<HTMLScriptElement>(`script#${id}[type="application/json"]`)
  if (!data) return null
  try {
    return JSON.parse(data.textContent || '') as T
  } catch {
    return null
  } finally {
    data.remove()
  }
}

function readInitialArticle(): PostResponse | null {
  const data = readPageData<PostResponse>('blog-article-data')
  const content = document.getElementById('blog-article-content')
  if (!content || typeof data?.post?.slug !== 'string' || !Array.isArray(data.related)) return null
  return {
    post: { ...data.post, contentHtml: content.innerHTML },
    related: data.related,
    neighbors: data.neighbors ?? { previous: null, next: null },
  }
}

function readInitialNotes(): InitialNotes | null {
  const data = readPageData<InitialNotes>('blog-notes-data')
  if (
    !data ||
    !data.criteria ||
    !Array.isArray(data.items) ||
    data.limit !== 12 ||
    !Number.isSafeInteger(data.page) ||
    !Number.isSafeInteger(data.pages) ||
    !Number.isSafeInteger(data.total)
  )
    return null
  return data
}

const router = createBrowserRouter(
  [
    {
      path: '*',
      element: <App initialArticle={readInitialArticle()} initialNotes={readInitialNotes()} />,
    },
  ],
  {
    basename: import.meta.env.BASE_URL,
  },
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
