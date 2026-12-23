import { describe, expect, it } from 'vitest'
import { formatItemNo, sortItemsByPosition, truncate } from './format'
import type { Item } from './types'
import { applyEntryKey, resolveLetter } from './keyboard'
import { createGroup, createSession } from './session'
import { normalizeAnswer, validateAnswer } from './validation'

describe('编号', () => {
  it('按组号与项号从 1 开始', () => {
    expect(formatItemNo(0, 0)).toBe('1.1')
    expect(formatItemNo(2, 4)).toBe('3.5')
  })
})

describe('键盘映射', () => {
  it('数字键映射 A–J', () => {
    expect(resolveLetter('1', true)).toBe('A')
    expect(resolveLetter('0', true)).toBe('J')
    expect(resolveLetter('1', false)).toBeNull()
  })

  it('单选替换，多选追加，重复输入返回提示', () => {
    expect(applyEntryKey({ type: 'single_choice', buffer: 'A', useNumberMapping: true }, '2')).toEqual({
      kind: 'buffer',
      answer: 'B',
    })
    expect(applyEntryKey({ type: 'multiple_choice', buffer: 'AB', useNumberMapping: true }, '2')).toEqual({
      kind: 'duplicate',
      message: '选项 B 已选择，不能重复输入',
    })
    expect(applyEntryKey({ type: 'multiple_choice', buffer: 'AB', useNumberMapping: true }, '3')).toEqual({
      kind: 'buffer',
      answer: 'ABC',
    })
  })

  it('判断题与排序题', () => {
    expect(applyEntryKey({ type: 'true_false', buffer: '', useNumberMapping: true }, '1')).toEqual({
      kind: 'buffer',
      answer: 'Y',
    })
    expect(applyEntryKey({ type: 'true_false', buffer: '', useNumberMapping: true }, 'n')).toEqual({
      kind: 'buffer',
      answer: 'N',
    })
    expect(applyEntryKey({ type: 'ordering', buffer: '31', useNumberMapping: true }, '2')).toEqual({
      kind: 'buffer',
      answer: '312',
    })
    expect(applyEntryKey({ type: 'ordering', buffer: '312', useNumberMapping: true }, '1')).toEqual({
      kind: 'buffer',
      answer: '3121',
    })
  })

  it('空格与退格', () => {
    expect(applyEntryKey({ type: 'single_choice', buffer: 'A', useNumberMapping: true }, ' ').kind).toBe('confirm')
    expect(applyEntryKey({ type: 'multiple_choice', buffer: 'AB', useNumberMapping: true }, 'Backspace').kind).toBe(
      'backspace',
    )
  })
})

describe('答案校验', () => {
  it('多选去重并排序', () => {
    expect(normalizeAnswer('multiple_choice', 'cbaa')).toBe('ABC')
  })

  it('排序序列必须为 1..n 各一次', () => {
    expect(validateAnswer('ordering', '3124').ok).toBe(true)
    expect(validateAnswer('ordering', '1124').ok).toBe(false)
    expect(validateAnswer('ordering', '127').ok).toBe(false)
  })

  it('判断题归一化', () => {
    expect(normalizeAnswer('true_false', '对')).toBe('Y')
    expect(normalizeAnswer('true_false', 'false')).toBe('N')
  })
})

describe('会话', () => {
  it('新建组记录组号并设为当前组', () => {
    let session = createSession('pdf_1', 'demo.pdf')
    const first = createGroup(session, 'single_choice')
    session = first.session
    const second = createGroup(session, 'true_false')
    expect(first.group.label).toBe('单选题（1）')
    expect(second.group.label).toBe('判断题（2）')
    expect(second.session.currentGroupId).toBe(second.group.id)
  })

  it('简答预览截断', () => {
    expect(truncate('a'.repeat(40), 10)).toHaveLength(11)
  })
})

describe('按位置整理', () => {
  const make = (id: string, page: number, x: number, y: number, height = 0.02): Item => ({
    id,
    answer: id,
    page,
    bbox: { x, y, width: 0.05, height },
    located: true,
    source: 'page',
    createdAt: 0,
    updatedAt: 0,
  })

  it('按页码、自上而下、同一行从左到右', () => {
    const items = [
      make('d', 2, 0.2, 0.1),
      make('c', 1, 0.6, 0.4),
      make('b', 1, 0.1, 0.4),
      make('a', 1, 0.6, 0.1),
    ]
    expect(sortItemsByPosition(items).map((item) => item.id)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('同一行不同高度也按从左到右', () => {
    const items = [make('right', 1, 0.8, 0.3, 0.06), make('left', 1, 0.2, 0.32, 0.06)]
    expect(sortItemsByPosition(items).map((item) => item.id)).toEqual(['left', 'right'])
  })

  it('未定位项保持原顺序放在末尾', () => {
    const unlocated: Item = { ...make('u2', 1, 0, 0), located: false, bbox: null }
    const unlocated2: Item = { ...make('u1', 1, 0, 0), located: false, bbox: null }
    const items = [unlocated, make('b', 1, 0.3, 0.5), unlocated2, make('a', 1, 0.1, 0.2)]
    expect(sortItemsByPosition(items).map((item) => item.id)).toEqual(['a', 'b', 'u2', 'u1'])
  })
})
