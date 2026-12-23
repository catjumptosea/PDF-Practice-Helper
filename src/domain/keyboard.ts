import type { QuestionType } from './types'

export const LETTER_KEYS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'] as const

const DIGIT_TO_LETTER: Record<string, string> = {
  '1': 'A',
  '2': 'B',
  '3': 'C',
  '4': 'D',
  '5': 'E',
  '6': 'F',
  '7': 'G',
  '8': 'H',
  '9': 'I',
  '0': 'J',
}

export type EntryKeyResult =
  | { kind: 'buffer'; answer: string }
  | { kind: 'duplicate'; message: string }
  | { kind: 'confirm' }
  | { kind: 'backspace' }
  | { kind: 'escape' }
  | { kind: 'ignore' }

interface KeyContext {
  type: QuestionType
  buffer: string
  useNumberMapping: boolean
}

export function normalizeKey(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): string {
  if (/^Key[A-Z]$/.test(event.code)) return event.code.slice(3)
  if (/^Digit\d$/.test(event.code)) return event.code.slice(5)
  return event.key
}

export function applyEntryKey(ctx: KeyContext, key: string): EntryKeyResult {
  const { type, buffer, useNumberMapping } = ctx
  if (key === ' ' || key === 'Enter') return { kind: 'confirm' }
  if (key === 'Backspace' || key === 'Delete') return { kind: 'backspace' }
  if (key === 'Escape') return { kind: 'escape' }

  if (type === 'single_choice' || type === 'multiple_choice') {
    const letter = resolveLetter(key, useNumberMapping)
    if (!letter) return { kind: 'ignore' }
    if (type === 'single_choice') return { kind: 'buffer', answer: letter }
    if (buffer.includes(letter)) return { kind: 'duplicate', message: `选项 ${letter} 已选择，不能重复输入` }
    return { kind: 'buffer', answer: buffer + letter }
  }

  if (type === 'true_false') {
    const upper = key.toUpperCase()
    if (upper === 'Y' || upper === 'T' || (useNumberMapping && key === '1')) return { kind: 'buffer', answer: 'Y' }
    if (upper === 'N' || upper === 'F' || (useNumberMapping && key === '2')) return { kind: 'buffer', answer: 'N' }
    return { kind: 'ignore' }
  }

  if (type === 'ordering') {
    if (/^(Digit)?\d$/.test(key)) return { kind: 'buffer', answer: buffer + key.slice(-1) }
    return { kind: 'ignore' }
  }

  return { kind: 'ignore' }
}

export function resolveLetter(key: string, useNumberMapping: boolean): string | null {
  const upper = key.toUpperCase()
  if (/^[A-J]$/.test(upper)) return upper
  if (useNumberMapping && /^\d$/.test(key)) return DIGIT_TO_LETTER[key] ?? null
  return null
}

export function removeLastChar(value: string): string {
  return value.slice(0, -1)
}
