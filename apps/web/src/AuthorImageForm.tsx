import { useRef, useState } from 'react'
import { imageByteLimit } from './author-api'

export interface ImageInsertion {
  file: File
  alt: string
}

export function AuthorImageForm({
  disabled,
  onInsert,
}: {
  disabled: boolean
  onInsert: (image: ImageInsertion) => Promise<boolean | undefined>
}) {
  const details = useRef<HTMLDetailsElement>(null)
  const [error, setError] = useState('')
  return (
    <details className="author-image-form" ref={details}>
      <summary>본문에 이미지 넣기</summary>
      <form
        onSubmit={async (event) => {
          event.preventDefault()
          const form = event.currentTarget
          const values = new FormData(form)
          const file = (form.elements.namedItem('image') as HTMLInputElement).files?.[0]
          const alt = String(values.get('alt') || '').trim()
          if (!file || !alt || !file.size || file.size > imageByteLimit) {
            setError('512 KiB 이하의 이미지와 이미지 설명을 입력해 주세요.')
            return
          }
          setError('')
          if (await onInsert({ file, alt })) {
            form.reset()
            if (details.current) details.current.open = false
            details.current?.querySelector('summary')?.focus()
          }
        }}
      >
        <fieldset disabled={disabled}>
          <label>
            이미지 파일 <small>PNG · JPEG · 정지 WebP · 최대 512 KiB</small>
            <input name="image" type="file" accept="image/png,image/jpeg,image/webp" required />
          </label>
          <label>
            이미지 설명 <input name="alt" type="text" maxLength={240} required />
          </label>
          <button type="submit" className="author-button">
            이미지 넣고 초안 저장
          </button>
          {error ? <p role="alert">{error}</p> : null}
        </fieldset>
      </form>
    </details>
  )
}
