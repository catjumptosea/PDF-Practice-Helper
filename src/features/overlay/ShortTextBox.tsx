import { useEffect, useRef } from 'react'

interface ShortTextBoxProps {
  text: string
  completed: boolean
  autoFocus?: boolean
  onChange?: (value: string) => void
  onComplete?: () => void
  onCancel?: () => void
}

export function ShortTextBox({ text, completed, autoFocus, onChange, onComplete, onCancel }: ShortTextBoxProps) {
  const ref = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    if (autoFocus && !completed) ref.current?.focus()
  }, [autoFocus, completed])

  if (completed) return <span className="short-answer-text">{text}</span>

  return (
    <>
      <textarea
        ref={ref}
        className="short-editor"
        value={text}
        placeholder="输入简答内容，Enter 换行"
        onChange={(event) => onChange?.(event.target.value)}
        onPointerDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation()
            onCancel?.()
          }
        }}
      />
      <button
        type="button"
        className="short-complete-btn"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          onComplete?.()
        }}
      >
        完成
      </button>
    </>
  )
}
