import { getTypeMeta } from './questionTypes'
import type { BBox, Group, Item, QuestionType, Session } from './types'

export const SCHEMA_VERSION = 1

export function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}_${random}`
}

export function createSession(pdfId: string, pdfName: string): Session {
  const now = Date.now()
  return {
    id: uid('s'),
    schemaVersion: SCHEMA_VERSION,
    pdfId,
    pdfName,
    groupSeq: 0,
    itemSeq: 0,
    currentGroupId: null,
    groups: [],
    createdAt: now,
    updatedAt: now,
  }
}

export function createGroup(session: Session, type: QuestionType): { session: Session; group: Group } {
  const groupSeq = session.groupSeq + 1
  const group: Group = {
    id: uid('g'),
    type,
    label: `${getTypeMeta(type).name}（${groupSeq}）`,
    collapsed: false,
    items: [],
  }
  return {
    group,
    session: {
      ...session,
      groupSeq,
      groups: [...session.groups, group],
      currentGroupId: group.id,
      updatedAt: Date.now(),
    },
  }
}

export function createItem(
  session: Session,
  input: { answer: string; page: number; bbox: BBox | null; located: boolean; source: Item['source'] },
): { session: Session; item: Item } {
  const now = Date.now()
  const itemSeq = session.itemSeq + 1
  const item: Item = {
    id: `i_${itemSeq}_${Math.random().toString(36).slice(2, 6)}`,
    answer: input.answer,
    page: input.page,
    bbox: input.bbox,
    located: input.located,
    source: input.source,
    createdAt: now,
    updatedAt: now,
  }
  return { session: { ...session, itemSeq, updatedAt: now }, item }
}

export function pdfStorageKey(pdfId: string): string {
  return `quiz-helper:session:${pdfId}`
}

export function safeParseSession(raw: string | null): Session | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Session
    if (!parsed || !Array.isArray(parsed.groups) || typeof parsed.pdfId !== 'string') return null
    if (typeof parsed.groupSeq !== 'number' || typeof parsed.itemSeq !== 'number') {
      return { ...parsed, groupSeq: parsed.groups.length, itemSeq: countItems(parsed) }
    }
    return parsed
  } catch {
    return null
  }
}

function countItems(session: Session): number {
  return session.groups.reduce((total, group) => total + (Array.isArray(group.items) ? group.items.length : 0), 0)
}
