import { beforeEach, describe, expect, it } from 'vitest'
import { createSession } from '../domain/session'
import type { Session } from '../domain/types'
import { useSessionStore } from './useSessionStore'

function itemsOf(session: Session | null): string[] {
  return session?.groups[0]?.items.map((item) => item.answer) ?? []
}

describe('组内拖动排序', () => {
  beforeEach(() => {
    const store = useSessionStore.getState()
    store.loadSession(createSession('pdf_test', 'test.pdf'))
  })

  it('同组内移动后项号按新顺序重排', () => {
    const store = useSessionStore.getState()
    store.addGroup('single_choice')
    const groupId = useSessionStore.getState().session!.groups[0].id
    const answers = ['A', 'B', 'C', 'D']
    answers.forEach((answer) => {
      useSessionStore.getState().setPending({
        groupId,
        answer,
        page: 1,
        bbox: { x: 0.1, y: 0.1, width: 0, height: 0 },
      })
      useSessionStore.getState().commitPending()
    })
    expect(itemsOf(useSessionStore.getState().session)).toEqual(['A', 'B', 'C', 'D'])

    const session = useSessionStore.getState().session!
    const itemA = session.groups[0].items[0]
    useSessionStore.getState().moveItemWithinGroup(itemA.id, 2)
    expect(itemsOf(useSessionStore.getState().session)).toEqual(['B', 'C', 'A', 'D'])

    const itemD = useSessionStore.getState().session!.groups[0].items[3]
    useSessionStore.getState().moveItemWithinGroup(itemD.id, 0)
    expect(itemsOf(useSessionStore.getState().session)).toEqual(['D', 'B', 'C', 'A'])
  })

  it('跨组拖拽被拒绝：只能在本组内移动', () => {
    const store = useSessionStore.getState()
    store.addGroup('single_choice')
    const firstGroupId = useSessionStore.getState().session!.groups[0].id
    store.setPending({ groupId: firstGroupId, answer: 'A', page: 1, bbox: { x: 0.1, y: 0.1, width: 0, height: 0 } })
    useSessionStore.getState().commitPending()
    store.addGroup('true_false')
    const secondGroupId = useSessionStore.getState().session!.groups[1].id
    store.setPending({ groupId: secondGroupId, answer: 'Y', page: 2, bbox: { x: 0.2, y: 0.2, width: 0, height: 0 } })
    useSessionStore.getState().commitPending()

    const session = useSessionStore.getState().session!
    const itemFromFirst = session.groups[0].items[0].id
    const firstCount = session.groups[0].items.length
    const secondCount = session.groups[1].items.length

    // 目标下标超出第一组范围时被夹取到组内边界，不会移动到第二组
    useSessionStore.getState().moveItemWithinGroup(itemFromFirst, 99)
    const after = useSessionStore.getState().session!
    expect(after.groups[0].items).toHaveLength(firstCount)
    expect(after.groups[1].items).toHaveLength(secondCount)
    expect(after.groups[1].items.map((item) => item.answer)).toEqual(['Y'])
    expect(after.groups[0].items[0].id).toBe(itemFromFirst)
  })

  it('按文档位置一键整理本组顺序，未定位项留在末尾', () => {
    const store = useSessionStore.getState()
    store.addGroup('single_choice')
    const groupId = useSessionStore.getState().session!.groups[0].id
    const commit = (answer: string, x: number, y: number, page = 1) => {
      useSessionStore.getState().setPending({ groupId, answer, page, bbox: { x, y, width: 0.02, height: 0.02 } })
      useSessionStore.getState().commitPending()
    }
    commit('D', 0.6, 0.1)
    commit('A', 0.6, 0.4)
    commit('C', 0.1, 0.4)
    commit('B', 0.1, 0.1)
    const unlocatedId = useSessionStore.getState().insertItem(groupId, 2)

    useSessionStore.getState().sortGroupByPosition(groupId)
    const answers = useSessionStore.getState().session!.groups[0].items.map((item) => item.answer)
    expect(answers).toEqual(['B', 'D', 'C', 'A', ''])
    expect(useSessionStore.getState().session!.groups[0].items.at(-1)!.id).toBe(unlocatedId)
  })
})
