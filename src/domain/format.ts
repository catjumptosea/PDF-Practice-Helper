import type { Group, Item, QuestionType } from './types'

export function formatItemNo(groupIndex: number, itemIndex: number): string {
  return `${groupIndex + 1}.${itemIndex + 1}`
}

export function formatGroupTitle(groupIndex: number, label: string): string {
  const match = label.match(/^(.*?)[（(]\d+[）)]$/)
  const base = match ? match[1] : label
  return `${base}（${groupIndex + 1}）`
}

export function truncate(text: string, max = 26): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  return normalized.length > max ? `${normalized.slice(0, max)}…` : normalized
}

export function itemPreview(type: QuestionType, answer: string): string {
  if (!answer) return '（空）'
  if (type === 'short_answer') return truncate(answer)
  return answer
}

export function indexItem(groups: Group[], itemId: string): { groupIndex: number; itemIndex: number } | null {
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const itemIndex = groups[groupIndex].items.findIndex((item) => item.id === itemId)
    if (itemIndex >= 0) return { groupIndex, itemIndex }
  }
  return null
}

export function findItem(groups: Group[], itemId: string): { group: Group; item: Item } | null {
  for (const group of groups) {
    const item = group.items.find((candidate) => candidate.id === itemId)
    if (item) return { group, item }
  }
  return null
}

/** 同一行判定阈值：纵向中心差小于页面高度的 2.5% 视为同一行 */
const SAME_LINE_RATIO = 0.025

function sameLine(a: Item, b: Item): boolean {
  if (a.page !== b.page || !a.bbox || !b.bbox) return false
  const centerA = a.bbox.y + (a.bbox.height || 0) / 2
  const centerB = b.bbox.y + (b.bbox.height || 0) / 2
  return Math.abs(centerA - centerB) < SAME_LINE_RATIO
}

/**
 * 按答案在文档中的位置排序：先页码，再自上而下；同一行内从左到右。
 * 未定位的答案无法参与位置比较，保持原有相对顺序放在末尾。
 */
export function sortItemsByPosition(items: Item[]): Item[] {
  const located = items.filter((item) => item.located && item.bbox)
  const unlocated = items.filter((item) => !(item.located && item.bbox))

  const sorted: Item[] = []
  const remaining = [...located].sort((a, b) =>
    a.page !== b.page ? a.page - b.page : (a.bbox?.y ?? 0) - (b.bbox?.y ?? 0) || (a.bbox?.x ?? 0) - (b.bbox?.x ?? 0),
  )

  while (remaining.length > 0) {
    const first = remaining.shift()!
    const line = [first]
    // 收集与 first 处于同一页、同一纵向行的答案
    for (let index = 0; index < remaining.length; ) {
      if (sameLine(first, remaining[index])) {
        line.push(...remaining.splice(index, 1))
      } else {
        index += 1
      }
    }
    line.sort((a, b) => (a.bbox?.x ?? 0) - (b.bbox?.x ?? 0))
    sorted.push(...line)
  }

  return [...sorted, ...unlocated]
}
