import { useLayoutEffect, useRef } from 'react'
import { applyEntryKey, normalizeKey, removeLastChar } from '../../domain/keyboard'
import type { QuestionType } from '../../domain/types'

interface EntryKeysOptions {
  active: boolean
  type: QuestionType
  buffer: string
  useNumberMapping: boolean
  onChange: (value: string) => void
  onDuplicate?: (message: string) => void
  onConfirm: () => void
  onDiscard: () => void
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable
}

export function useEntryKeys(options: EntryKeysOptions): void {
  const { active, type, buffer, useNumberMapping, onChange, onDuplicate, onConfirm, onDiscard } = options
  const latest = useRef(options)
  latest.current = options

  useLayoutEffect(() => {
    if (!active) return
    const handler = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const typing = document.activeElement instanceof HTMLElement && isEditableTarget(document.activeElement)
      if (typing || isEditableTarget(event.target)) return
      const key = normalizeKey(event)
      const current = latest.current
      const result = applyEntryKey({ type: current.type, buffer: current.buffer, useNumberMapping: current.useNumberMapping }, key)
      if (result.kind === 'ignore') return
      event.preventDefault()
      event.stopPropagation()
      if (result.kind === 'buffer') current.onChange(result.answer)
      else if (result.kind === 'duplicate') current.onDuplicate?.(result.message)
      else if (result.kind === 'confirm') current.onConfirm()
      else if (result.kind === 'backspace') current.onChange(removeLastChar(current.buffer))
      else if (result.kind === 'escape') current.onDiscard()
    }
    window.addEventListener('keydown', handler, true)
    return () => {
      window.removeEventListener('keydown', handler, true)
    }
  }, [active, type, buffer, useNumberMapping, onChange, onDuplicate, onConfirm, onDiscard])
}
