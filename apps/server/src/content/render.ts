import hljs from 'highlight.js/lib/common'
import { Marked } from 'marked'
import { markedHighlight } from 'marked-highlight'
import { type DefaultTreeAdapterTypes as Dom, parse, parseFragment, serialize } from 'parse5'
import sanitizeHtml from 'sanitize-html'
import type { ContentFormat } from '../types.js'

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const markdown = new Marked(
  markedHighlight({
    emptyLangClass: 'hljs',
    langPrefix: 'hljs language-',
    highlight(code, language) {
      // Unlabelled/unknown fences are plain text. Auto-detection tries every grammar
      // and can monopolize the API process while an author types a preview.
      // Bound work for large pasted files even when a language is supplied.
      if (code.length <= 16_384 && language && hljs.getLanguage(language)) {
        return hljs.highlight(code, { language }).value
      }
      return escapeHtml(code)
    },
  }),
  {
    gfm: true,
    breaks: false,
    renderer: {
      html({ text }) {
        return /^<br\s*\/?\s*>$/i.test(text.trim()) ? '<br>' : escapeHtml(text)
      },
    },
  },
)

const allowedTags = [
  ...sanitizeHtml.defaults.allowedTags,
  'article',
  'section',
  'figure',
  'figcaption',
  'details',
  'summary',
  'mark',
  'kbd',
  'samp',
  'sub',
  'sup',
]

function slugifyHeading(value: string): string {
  const slug = value
    .normalize('NFC')
    .toLocaleLowerCase('ko-KR')
    .replace(/[^\p{Letter}\p{Number}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
  return slug || 'section'
}

const hiddenText = new Set(['script', 'style', 'noscript'])
const excludedBodyTags = new Set([
  ...hiddenText,
  'iframe',
  'object',
  'embed',
  'form',
  'meta',
  'link',
])

// Walk parsed HTML in document order without recursive calls for nested content.
function* descendants(root: Dom.ParentNode): Generator<Dom.ChildNode> {
  const stack = [root.childNodes.values()]
  while (stack.length) {
    const next = stack.at(-1)?.next()
    if (!next || next.done) {
      stack.pop()
      continue
    }
    const node = next.value
    yield node
    if ('childNodes' in node) stack.push(node.childNodes.values())
  }
}

function textContent(root: Dom.ParentNode): string {
  let text = ''
  for (const node of descendants(root)) {
    if ('value' in node) text += node.value
  }
  return text
}

function extractHtmlBody(input: string): string {
  const document = parse(input)
  let body: Dom.ParentNode = document
  for (const node of descendants(document)) {
    if (!('tagName' in node)) continue
    if (node.tagName === 'body') body = node
    node.childNodes = node.childNodes.filter(
      (child) => !('tagName' in child) || !excludedBodyTags.has(child.tagName),
    )
  }
  return serialize(body)
}

function plainTextToHtml(input: string): string {
  const escaped = escapeHtml(input)
  return escaped
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
    .join('\n')
}

function sanitize(input: string): string {
  return sanitizeHtml(input, {
    allowedTags,
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
      code: ['class'],
      pre: ['class'],
      div: ['class'],
      span: ['class'],
      h1: ['id'],
      h2: ['id'],
      h3: ['id'],
      h4: ['id'],
      h5: ['id'],
      h6: ['id'],
      th: ['colspan', 'rowspan', 'scope'],
      td: ['colspan', 'rowspan'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    allowedSchemesByTag: {
      img: ['http', 'https'],
    },
    allowProtocolRelative: false,
    enforceHtmlBoundary: true,
    transformTags: {
      a: (_tagName, attributes) => {
        const isExternal = /^https?:\/\//i.test(attributes.href || '')
        return {
          tagName: 'a',
          attribs: {
            ...attributes,
            ...(isExternal ? { target: '_blank', rel: 'noopener noreferrer' } : {}),
          },
        }
      },
      img: (_tagName, attributes) => ({
        tagName: 'img',
        attribs: { ...attributes, loading: 'lazy' },
      }),
    },
  })
}

function addHeadingIds(input: string): string {
  const fragment = parseFragment(input)
  const occurrences = new Map<string, number>()
  const usedIds = new Set<string>()

  for (const heading of descendants(fragment)) {
    if (!('tagName' in heading) || !/^h[1-6]$/.test(heading.tagName)) continue
    const base = slugifyHeading(textContent(heading))
    let count = (occurrences.get(base) ?? 0) + 1
    let id = count === 1 ? base : `${base}-${count}`
    while (usedIds.has(id)) {
      count += 1
      id = `${base}-${count}`
    }
    occurrences.set(base, count)
    usedIds.add(id)
    const existing = heading.attrs.find((attr) => attr.name === 'id')
    if (existing) existing.value = id
    else heading.attrs.push({ name: 'id', value: id })
  }

  return serialize(fragment)
}

export function renderContent(input: string, format: ContentFormat): string {
  const rendered =
    format === 'markdown'
      ? String(markdown.parse(input))
      : format === 'html'
        ? extractHtmlBody(input)
        : plainTextToHtml(input)

  return addHeadingIds(sanitize(rendered))
}

export function stripMarkup(input: string): string {
  const document = parse(input)
  for (const node of descendants(document)) {
    if ('tagName' in node && hiddenText.has(node.tagName)) node.childNodes = []
  }
  return textContent(document).replace(/\s+/g, ' ').trim()
}
