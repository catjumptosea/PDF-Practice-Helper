import { create } from 'zustand'
import { formatGroupTitle, sortItemsByPosition } from '../domain/format'
import { validateAnswer } from '../domain/validation'
import { createGroup, createItem, pdfStorageKey } from '../domain/session'
import type { BBox, Group, Item, QuestionType, Session } from '../domain/types'

export interface PendingEntry {
  groupId: string
  answer: string
  page: number
  bbox: BBox
}

export interface ToastState {
  id: number
  message: string
  tone: 'info' | 'error'
}

interface SessionState {
  session: Session | null
  pending: PendingEntry | null
  pendingLocationItemId: string | null
  activeItemId: string | null
  editingItemId: string | null
  editingAnswer: string | null
  editingItemId2: string | null
  cursorItemId: string | null
  flashItemId: string | null
  focusRequest: { page: number; bbox: BBox; key: number } | null
  toast: ToastState | null
  loadSession: (session: Session) => void
  addGroup: (type: QuestionType) => void
  setCurrentGroup: (groupId: string) => void
  renameGroup: (groupId: string, name: string) => void
  toggleGroup: (groupId: string) => void
  deleteGroup: (groupId: string) => void
  setPending: (pending: PendingEntry | null) => void
  commitPending: () => void
  discardPending: () => void
  updateItem: (itemId: string, answer: string) => void
  commitItemEntry: (itemId: string, answer: string) => void
  deleteItem: (itemId: string) => void
  insertItem: (groupId: string, index: number) => string
  moveItemWithinGroup: (itemId: string, targetIndex: number) => void
  sortGroupByPosition: (groupId: string) => void
  placePendingItem: (page: number, bbox: BBox) => void
  beginLocating: (itemId: string) => void
  relocateItem: (itemId: string, page: number, bbox: BBox) => void
  setActiveItem: (itemId: string | null) => void
  setEditingDraft: (itemId: string | null, answer: string | null) => void
  beginEditingItem: (itemId: string) => void
  endEditing: () => void
  setCursorItem: (itemId: string | null) => void
  flash: (itemId: string | null) => void
  jumpToItem: (itemId: string) => void
  notify: (message: string, tone?: ToastState['tone']) => void
}

  let flashTimer: ReturnType<typeof setTimeout> | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined
let toastSeq = 0

function bump(session: Session, groups: Group[]): Session {
  return { ...session, groups, updatedAt: Date.now() }
}

function mapGroup(session: Session, groupId: string, update: (group: Group) => Group): Session {
  return bump(
    session,
    session.groups.map((group) => (group.id === groupId ? update(group) : group)),
  )
}

export const useSessionStore = create<SessionState>((set, get) => ({
  session: null,
  pending: null,
  pendingLocationItemId: null,
  activeItemId: null,
  editingItemId: null,
  editingAnswer: null,
  editingItemId2: null,
  cursorItemId: null,
  flashItemId: null,
  focusRequest: null,
  toast: null,

  loadSession: (session) => set({ session, pending: null, pendingLocationItemId: null, activeItemId: null }),

  addGroup: (type) => {
    const session = get().session
    if (!session) return
    set({ session: createGroup(session, type).session, pending: null, pendingLocationItemId: null, activeItemId: null })
  },

  setCurrentGroup: (groupId) => {
    const session = get().session
    if (!session || session.currentGroupId === groupId) return
    const { pending } = get()
    if (pending && !get().pendingLocationItemId) get().commitPending()
    const draftItemId = get().editingItemId
    const draftAnswer = get().editingAnswer
    if (draftItemId && draftAnswer !== null) get().commitItemEntry(draftItemId, draftAnswer)
    const latest = get().session ?? session
    set({
      session: { ...latest, currentGroupId: groupId, updatedAt: Date.now() },
      activeItemId: null,
      editingItemId: null,
      editingAnswer: null,
      editingItemId2: null,
      pendingLocationItemId: null,
    })
  },

  renameGroup: (groupId, name) => {
    const session = get().session
    const trimmed = name.trim()
    if (!session || !trimmed) return
    set({
      session: mapGroup(session, groupId, (group) => ({
        ...group,
        label: formatGroupTitle(session.groups.indexOf(group), trimmed),
      })),
    })
  },

  toggleGroup: (groupId) => {
    const session = get().session
    if (!session) return
    set({ session: mapGroup(session, groupId, (group) => ({ ...group, collapsed: !group.collapsed })) })
  },

  deleteGroup: (groupId) => {
    const session = get().session
    if (!session) return
    const groups = session.groups.filter((group) => group.id !== groupId)
    set({
      session: {
        ...bump(session, groups),
        currentGroupId: session.currentGroupId === groupId ? null : session.currentGroupId,
      },
    })
  },

  setPending: (pending) => set({ pending, activeItemId: null }),

  commitPending: () => {
    const { session, pending } = get()
    if (!session || !pending) return
    const group = session.groups.find((candidate) => candidate.id === pending.groupId)
    if (!group) {
      set({ pending: null })
      return
    }
    const answer = pending.answer.trim()
    if (!answer) {
      set({ pending: null, activeItemId: null })
      return
    }
    const result = validateAnswer(group.type, answer)
    if (!result.ok) {
      get().notify(result.reason, 'error')
      if (group.type === 'ordering') set({ pending: { ...pending, answer: '' } })
      return
    }
    const { session: withItem, item } = createItem(session, {
      answer,
      page: pending.page,
      bbox: pending.bbox,
      located: true,
      source: 'page',
    })
    set({
      session: mapGroup(withItem, group.id, (target) => ({ ...target, items: [...target.items, item] })),
      pending: null,
      activeItemId: null,
    })
    get().flash(item.id)
  },

  discardPending: () => set({ pending: null, activeItemId: null }),

  updateItem: (itemId, answer) => {
    const session = get().session
    if (!session) return
    set({
      session: bump(
        session,
        session.groups.map((group) => ({
          ...group,
          items: group.items.map((item) =>
            item.id === itemId ? { ...item, answer, updatedAt: Date.now() } : item,
          ),
        })),
      ),
    })
  },

  commitItemEntry: (itemId, answer) => {
    const session = get().session
    if (!session) return
    const group = session.groups.find((candidate) => candidate.items.some((item) => item.id === itemId))
    if (!group) return
    const result = validateAnswer(group.type, answer)
    if (!result.ok) {
      get().notify(result.reason, 'error')
      if (group.type === 'ordering') {
        set({
          session: bump(
            session,
            session.groups.map((candidate) => ({
              ...candidate,
              items: candidate.items.map((item) => (item.id === itemId ? { ...item, answer: '', updatedAt: Date.now() } : item)),
            })),
          ),
        })
      }
      return
    }
    get().updateItem(itemId, group.type === 'short_answer' ? answer.trim() : answer)
    set({ activeItemId: null })
    get().flash(itemId)
  },

  deleteItem: (itemId) => {
    const session = get().session
    if (!session) return
    const { pending, pendingLocationItemId, activeItemId, cursorItemId } = get()
    set({
      session: bump(
        session,
        session.groups.map((group) => ({ ...group, items: group.items.filter((item) => item.id !== itemId) })),
      ),
      pending: pending && pendingLocationItemId === itemId ? null : pending,
      pendingLocationItemId: pendingLocationItemId === itemId ? null : pendingLocationItemId,
      activeItemId: activeItemId === itemId ? null : activeItemId,
      cursorItemId: cursorItemId === itemId ? null : cursorItemId,
    })
  },

  insertItem: (groupId, index) => {
    const session = get().session
    if (!session) return ''
    const { session: withItem, item } = createItem(session, {
      answer: '',
      page: 1,
      bbox: null,
      located: false,
      source: 'table',
    })
    set({
      session: mapGroup(withItem, groupId, (target) => {
        const items = [...target.items]
        const position = Math.max(0, Math.min(index, items.length))
        items.splice(position, 0, item)
        return { ...target, items, collapsed: false }
      }),
      pendingLocationItemId: item.id,
      pending: null,
      activeItemId: item.id,
    })
    get().notify('新行已创建：在 PDF 上点击目标位置完成定位', 'info')
    return item.id
  },

  moveItemWithinGroup: (itemId, targetIndex) => {
    const session = get().session
    if (!session) return
    const group = session.groups.find((candidate) => candidate.items.some((item) => item.id === itemId))
    if (!group) return
    const from = group.items.findIndex((item) => item.id === itemId)
    const to = Math.max(0, Math.min(targetIndex, group.items.length - 1))
    if (from === to) return
    const items = [...group.items]
    const [moved] = items.splice(from, 1)
    items.splice(to, 0, moved)
    set({
      session: mapGroup(session, group.id, (target) => ({ ...target, items })),
      cursorItemId: itemId,
    })
  },

  sortGroupByPosition: (groupId) => {
    const session = get().session
    if (!session) return
    const group = session.groups.find((candidate) => candidate.id === groupId)
    if (!group) return
    const locatedCount = group.items.filter((item) => item.located && item.bbox).length
    if (locatedCount < 2) {
      get().notify('本组已定位的答案不足 2 个，无需整理', 'info')
      return
    }
    const sorted = sortItemsByPosition(group.items)
    const changed = sorted.some((item, index) => item.id !== group.items[index].id)
    set({ session: mapGroup(session, groupId, (target) => ({ ...target, items: sorted })) })
    get().notify(changed ? `已按文档位置整理 ${locatedCount} 个答案` : '答案顺序已符合文档位置', 'info')
  },

  placePendingItem: (page, bbox) => {
    const { session, pendingLocationItemId } = get()
    if (!session || !pendingLocationItemId) return
    const target = session.groups
      .flatMap((group) => group.items)
      .find((item) => item.id === pendingLocationItemId)
    if (!target) {
      set({ pendingLocationItemId: null })
      return
    }
    set({
      session: bump(
        session,
        session.groups.map((group) => ({
          ...group,
          items: group.items.map((item) =>
            item.id === pendingLocationItemId ? { ...item, page, bbox, located: true, updatedAt: Date.now() } : item,
          ),
        })),
      ),
      pendingLocationItemId: null,
      activeItemId: null,
    })
    get().flash(pendingLocationItemId)
  },

  beginLocating: (itemId) => set({ pendingLocationItemId: itemId, pending: null, activeItemId: itemId }),

  relocateItem: (itemId, page, bbox) => {
    const session = get().session
    if (!session) return
    set((state) => {
      const latest = state.session
      if (!latest) return {}
      return {
        session: bump(
          latest,
          latest.groups.map((group) => ({
            ...group,
            items: group.items.map((item) =>
              item.id === itemId ? { ...item, page, bbox, located: true, updatedAt: Date.now() } : item,
            ),
          })),
        ),
        pendingLocationItemId: null,
      }
    })
  },

  setActiveItem: (itemId) => {
    const state = get()
    const editingItemId = state.editingItemId
    const editingAnswer = state.editingAnswer
    if (
      itemId &&
      editingItemId &&
      editingItemId !== itemId &&
      editingAnswer !== null &&
      !state.pending &&
      !state.pendingLocationItemId
    ) {
      state.commitItemEntry(editingItemId, editingAnswer)
    }
    set({
      activeItemId: itemId,
      editingItemId: null,
      editingAnswer: null,
      editingItemId2: null,
      cursorItemId: itemId,
      pending: itemId ? null : get().pending,
    })
  },

  setEditingDraft: (itemId, answer) => set({ editingItemId: itemId, editingAnswer: answer }),
  beginEditingItem: (itemId) => set({ editingItemId2: itemId, editingItemId: null, editingAnswer: null }),
  endEditing: () => set({ editingItemId2: null }),

  setCursorItem: (itemId) => set({ cursorItemId: itemId }),

  flash: (itemId) => {
    if (flashTimer) clearTimeout(flashTimer)
    set({ flashItemId: itemId })
    flashTimer = setTimeout(() => set({ flashItemId: null }), 2000)
  },

  jumpToItem: (itemId) => {
    const session = get().session
    const item = session?.groups.flatMap((group) => group.items).find((candidate) => candidate.id === itemId)
    if (!item || !item.bbox) {
      get().notify('该答案还未定位到 PDF 页面', 'error')
      return
    }
    set({ focusRequest: { page: item.page, bbox: item.bbox, key: Date.now() } })
    // 表格跳转时才滚动；此处复用同一事件让页面高亮该答案
    get().flash(itemId)
  },

  notify: (message, tone = 'info') => {
    const id = ++toastSeq
    set({ toast: { id, message, tone } })
    if (toastTimer) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      if (get().toast?.id === id) set({ toast: null })
    }, 2600)
  },
}))

export function selectItem(state: SessionState, itemId: string): { group: Group; item: Item } | null {
  const session = state.session
  if (!session) return null
  for (const group of session.groups) {
    const item = group.items.find((candidate) => candidate.id === itemId)
    if (item) return { group, item }
  }
  return null
}

export { pdfStorageKey }

export function persistSession(session: Session | null): void {
  if (!session) return
  try {
    localStorage.setItem(pdfStorageKey(session.pdfId), JSON.stringify(session))
    localStorage.setItem('quiz-helper:last-pdf', session.pdfId)
  } catch {
    // 本地存储不可用时静默降级，内存数据仍可继续作答
  }
}
