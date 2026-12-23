import { describe, expect, it } from 'vitest'
import { createGroup, createSession } from '../../domain/session'
import type { Item } from '../../domain/types'
import { sessionToMarkdown } from './exportSession'

describe('Markdown 导出', () => {
  it('输出分组标题、编号与页码', () => {
    let session = createSession('pdf_1', '真题.pdf')
    const created = createGroup(session, 'multiple_choice')
    session = created.session
    const item: Item = {
      id: 'i1',
      answer: 'ABC',
      page: 2,
      bbox: { x: 0.1, y: 0.2, width: 0, height: 0 },
      located: true,
      source: 'page',
      createdAt: 0,
      updatedAt: 0,
    }
    session = { ...session, groups: [{ ...created.group, items: [item] }] }
    const markdown = sessionToMarkdown(session)
    expect(markdown).toContain('## 多选题（1）')
    expect(markdown).toContain('1.1 · 第 2 页：ABC')
  })
})
