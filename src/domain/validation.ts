import type { QuestionType } from './types'

export type ValidationResult = { ok: true } | { ok: false; reason: string }

export function normalizeAnswer(type: QuestionType, raw: string): string {
  const trimmed = raw.trim()
  if (type === 'single_choice') {
    const letter = trimmed.toUpperCase().slice(-1)
    return /^[A-J]$/.test(letter) ? letter : ''
  }
  if (type === 'multiple_choice') {
    const letters = [...new Set(trimmed.toUpperCase().replace(/[^A-J]/g, '').split(''))]
    return letters.sort().join('')
  }
  if (type === 'true_false') {
    const upper = trimmed.toUpperCase()
    if (/^(Y|T|对|正确|TRUE)$/.test(upper)) return 'Y'
    if (/^(N|F|错|错误|FALSE)$/.test(upper)) return 'N'
    return ''
  }
  if (type === 'ordering') {
    return trimmed.replace(/\s+/g, '')
  }
  return trimmed
}

export function validateAnswer(type: QuestionType, raw: string): ValidationResult {
  const value = normalizeAnswer(type, raw)
  if (type === 'single_choice' && !value) return { ok: false, reason: '请输入 A–J 中的一个选项' }
  if (type === 'multiple_choice' && !value) return { ok: false, reason: '请输入至少一个选项（A–J）' }
  if (type === 'true_false' && !value) return { ok: false, reason: '请输入 Y / N' }

  if (type === 'ordering') {
    if (!value) return { ok: false, reason: '请输入数字序列，如 3124' }
    if (!/^\d+$/.test(value)) return { ok: false, reason: '排序答案只能是数字' }
    if (new Set(value.split('')).size !== value.length) return { ok: false, reason: '排序数字不能重复' }
    if (value.includes('0')) return { ok: false, reason: '排序序号从 1 开始，不能包含 0' }
    const max = Math.max(...value.split('').map(Number))
    if (max !== value.length) {
      return { ok: false, reason: `排序需使用 1–${value.length} 各一次，如 ${value.length === 4 ? '3124' : '312'}` }
    }
  }
  return { ok: true }
}

export function placeholderFor(type: QuestionType): string {
  if (type === 'true_false') return 'Y / N'
  if (type === 'ordering') return '如 3124'
  if (type === 'short_answer') return '输入答案…'
  return 'A–J'
}

export function mappingHint(type: QuestionType): string {
  if (type === 'single_choice' || type === 'multiple_choice') return '数字键 1–9 → A–I，0 → J'
  if (type === 'true_false') return '数字键 1 → Y，2 → N'
  if (type === 'ordering') return '直接输入数字序列'
  if (type === 'short_answer') return 'Enter 换行，点击「完成」保存'
  return ''
}

