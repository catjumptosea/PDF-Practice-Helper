import { Fragment, useEffect, useRef, useState } from 'react'
import { formatGroupTitle, formatItemNo, itemPreview } from '../../domain/format'
import { getTypeMeta } from '../../domain/questionTypes'
import type { Group, Item } from '../../domain/types'
import { placeholderFor, validateAnswer } from '../../domain/validation'
import { useSessionStore } from '../../store/useSessionStore'

export function AnswerTable() {
  const session = useSessionStore((state) => state.session)
  const cursorItemId = useSessionStore((state) => state.cursorItemId)
  const setCursorItem = useSessionStore((state) => state.setCursorItem)
  const [editing, setEditing] = useState<{ itemId: string; value: string } | null>(null)
  const [hoverInsert, setHoverInsert] = useState<{ groupId: string; index: number; key: string } | null>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())
  const lastScrollTarget = useRef<string | null>(null)
  const rowDrag = useRef<{ itemId: string; groupId: string; startY: number; active: boolean } | null>(null)
  const suppressRowClick = useRef(0)
  const [dragState, setDragState] = useState<{ itemId: string; groupId: string; from: number; to: number } | null>(null)

  const jumpToItem = useSessionStore((state) => state.jumpToItem)
  const setCurrentGroup = useSessionStore((state) => state.setCurrentGroup)
  const toggleGroup = useSessionStore((state) => state.toggleGroup)
  const renameGroup = useSessionStore((state) => state.renameGroup)
  const deleteGroup = useSessionStore((state) => state.deleteGroup)
  const deleteItem = useSessionStore((state) => state.deleteItem)
  const updateItem = useSessionStore((state) => state.updateItem)
  const insertItem = useSessionStore((state) => state.insertItem)
  const flash = useSessionStore((state) => state.flash)
  const beginLocating = useSessionStore((state) => state.beginLocating)
  const notify = useSessionStore((state) => state.notify)
  const moveItemWithinGroup = useSessionStore((state) => state.moveItemWithinGroup)
  const sortGroupByPosition = useSessionStore((state) => state.sortGroupByPosition)

  useEffect(() => {
    if (!cursorItemId || lastScrollTarget.current === cursorItemId) return
    lastScrollTarget.current = cursorItemId
    const row = rowRefs.current.get(cursorItemId)
    if (!row) return
    const section = row.closest('.table-section')
    if (!section) return
    const rowRect = row.getBoundingClientRect()
    const sectionRect = section.getBoundingClientRect()
    const outside = rowRect.top < sectionRect.top + 40 || rowRect.bottom > sectionRect.bottom - 8
    if (!outside) return
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
    section.scrollTo({
      top: section.scrollTop + (rowRect.top - sectionRect.top) - section.clientHeight / 2 + rowRect.height / 2,
      behavior,
    })
  }, [cursorItemId])

  useEffect(() => {
    if (!cursorItemId) lastScrollTarget.current = null
  }, [cursorItemId])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = rowDrag.current
      if (!drag) return
      if (!drag.active) {
        if (Math.abs(event.clientY - drag.startY) < 5) return
        drag.active = true
        document.body.classList.add('is-row-dragging')
      }
      event.preventDefault()
      const rows = Array.from(
        document.querySelectorAll<HTMLElement>(`.group-block[data-group-id="${drag.groupId}"] .table-row`),
      )
      let to = rows.length - 1
      rows.forEach((row, index) => {
        const rect = row.getBoundingClientRect()
        if (event.clientY < rect.top + rect.height / 2) {
          to = Math.min(to, index)
        }
      })
      if (rows.length === 0) return
      if (event.clientY < rows[0].getBoundingClientRect().top) to = 0
      const from = rows.findIndex((row) => row.dataset.itemId === drag.itemId)
      setDragState((previous) =>
        previous && previous.itemId === drag.itemId && previous.to === to ? previous : { itemId: drag.itemId, groupId: drag.groupId, from, to },
      )
    }
    const onUp = () => {
      const drag = rowDrag.current
      rowDrag.current = null
      document.body.classList.remove('is-row-dragging')
      if (!drag?.active) {
        setDragState(null)
        return
      }
      suppressRowClick.current = Date.now()
      setDragState((current) => {
        if (current && current.itemId === drag.itemId) {
          moveItemWithinGroup(drag.itemId, current.to)
        }
        return null
      })
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  })

  if (!session) return null

  const commitEdit = (group: Group, item: Item) => {
    if (!editing) return
    const result = validateAnswer(group.type, editing.value)
    if (!result.ok) {
      notify(result.reason, 'error')
      return
    }
    updateItem(item.id, group.type === 'short_answer' ? editing.value.trim() : editing.value.trim())
    setEditing(null)
    flash(item.id)
  }

  if (session.groups.length === 0) {
    return (
      <div className="table-empty">
        <div className="empty-title">还没有答案</div>
        <p>在上面选择题型创建分组，然后在 PDF 上点击题目位置开始作答。</p>
      </div>
    )
  }

  return (
    <div className="answer-table">
      {session.groups.map((group, groupIndex) => {
        const meta = getTypeMeta(group.type)
        const isCurrent = group.id === session.currentGroupId
        return (
          <div
            className={`group-block ${isCurrent ? 'is-current' : ''}`}
            key={group.id}
            data-group-id={group.id}
            style={{ ['--group-color' as string]: meta.color }}
          >
            <GroupHeader
              group={group}
              title={formatGroupTitle(groupIndex, group.label)}
              isCurrent={isCurrent}
              onContinue={() => setCurrentGroup(group.id)}
              onToggle={() => toggleGroup(group.id)}
              onRename={(name) => renameGroup(group.id, name)}
              onSortByPosition={() => sortGroupByPosition(group.id)}
              onDelete={() => deleteGroup(group.id)}
            />
            {!group.collapsed && (
              <div className="group-items">
                <InsertSlot
                  visible={hoverInsert?.key === `g:${group.id}:0`}
                  onShow={() => setHoverInsert({ groupId: group.id, index: 0, key: `g:${group.id}:0` })}
                  onHide={() => setHoverInsert(null)}
                  onInsert={() => insertItem(group.id, 0)}
                />
                {group.items.map((item, itemIndex) => {
                  const key = `g:${group.id}:${itemIndex + 1}`
                  const isEditing = editing?.itemId === item.id
                  return (
                    <Fragment key={item.id}>
                      <div
                        ref={(node) => {
                          if (node) rowRefs.current.set(item.id, node)
                          else rowRefs.current.delete(item.id)
                        }}
                        data-item-id={item.id}
                        className={[
                          'table-row',
                          cursorItemId === item.id ? 'is-selected' : '',
                          dragState?.itemId === item.id ? 'is-dragging' : '',
                          dragState &&
                          dragState.itemId !== item.id &&
                          dragState.to === itemIndex &&
                          dragState.to !== dragState.from
                            ? 'is-drop-before'
                            : '',
                          dragState &&
                          dragState.itemId !== item.id &&
                          dragState.to === itemIndex + 1 &&
                          dragState.to !== dragState.from + 1
                            ? 'is-drop-after'
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onPointerDown={(event) => {
                          if (event.button !== 0 || isEditing) return
                          if ((event.target as HTMLElement).closest('button, input, textarea')) return
                          rowDrag.current = { itemId: item.id, groupId: group.id, startY: event.clientY, active: false }
                        }}
                        onClick={() => {
                          if (Date.now() - suppressRowClick.current < 300) return
                          setCursorItem(item.id)
                          if (item.located) jumpToItem(item.id)
                          else beginLocating(item.id)
                        }}
                        onDoubleClick={() => setEditing({ itemId: item.id, value: item.answer })}
                      >
                        <span className="col-no">
                          <span className="drag-handle" title="按住拖动，仅可在本组内调整顺序">
                            ⋮⋮
                          </span>
                          {formatItemNo(groupIndex, itemIndex)}
                        </span>
                        <span className={`col-answer ${isEditing ? 'is-editing' : ''}`}>
                          {isEditing ? (
                            group.type === 'short_answer' ? (
                              <textarea
                                autoFocus
                                className="cell-editor cell-editor-multiline"
                                value={editing.value}
                                onChange={(event) => setEditing({ itemId: item.id, value: event.target.value })}
                                onKeyDown={(event) => {
                                  event.stopPropagation()
                                  if (event.key === 'Enter' && event.ctrlKey) {
                                    event.preventDefault()
                                    commitEdit(group, item)
                                  }
                                  if (event.key === 'Escape') setEditing(null)
                                }}
                                onBlur={() => commitEdit(group, item)}
                              />
                            ) : (
                              <input
                                autoFocus
                                className="cell-editor"
                                value={editing.value}
                                placeholder={placeholderFor(group.type)}
                                onChange={(event) => setEditing({ itemId: item.id, value: event.target.value })}
                                onKeyDown={(event) => {
                                  event.stopPropagation()
                                  if (event.key === 'Enter') {
                                    event.preventDefault()
                                    commitEdit(group, item)
                                  }
                                  if (event.key === 'Escape') setEditing(null)
                                }}
                                onBlur={() => commitEdit(group, item)}
                              />
                            )
                          ) : item.answer ? (
                            <span className="answer-text" title={item.answer}>
                              {itemPreview(group.type, item.answer)}
                            </span>
                          ) : (
                            <span className="answer-placeholder">双击输入答案</span>
                          )}
                        </span>
                        <span className="col-page">{item.located ? item.page : '—'}</span>
                        <span className="col-status">
                          {item.located ? (
                            <span className="status-chip is-located">已定位</span>
                          ) : (
                            <span className="status-chip">未定位</span>
                          )}
                        </span>
                        <span className="col-ops">
                          {!item.located && (
                            <button
                              type="button"
                              className="icon-btn"
                              title="定位到 PDF"
                              onClick={(event) => {
                                event.stopPropagation()
                                beginLocating(item.id)
                              }}
                            >
                              定位
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn icon-btn-danger"
                            title="删除"
                            onClick={(event) => {
                              event.stopPropagation()
                              deleteItem(item.id)
                            }}
                          >
                            删除
                          </button>
                        </span>
                      </div>
                      <InsertSlot
                        visible={hoverInsert?.key === key}
                        onShow={() => setHoverInsert({ groupId: group.id, index: itemIndex + 1, key })}
                        onHide={() => setHoverInsert(null)}
                        onInsert={() => insertItem(group.id, itemIndex + 1)}
                      />
                    </Fragment>
                  )
                })}
                {group.items.length === 0 && <div className="group-empty">在 PDF 上点击开始作答，或插入一行补录</div>}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}

function InsertSlot({
  visible,
  onShow,
  onHide,
  onInsert,
}: {
  visible: boolean
  onShow: () => void
  onHide: () => void
  onInsert: () => void
}) {
  return (
    <div className={`insert-slot ${visible ? 'is-visible' : ''}`} onMouseEnter={onShow} onMouseLeave={onHide}>
      <button
        type="button"
        className="insert-btn"
        onClick={(event) => {
          event.stopPropagation()
          onInsert()
          onHide()
        }}
      >
        + 插入答案
      </button>
    </div>
  )
}

function GroupHeader({
  group,
  title,
  isCurrent,
  onContinue,
  onToggle,
  onRename,
  onSortByPosition,
  onDelete,
}: {
  group: Group
  title: string
  isCurrent: boolean
  onContinue: () => void
  onToggle: () => void
  onRename: (name: string) => void
  onSortByPosition: () => void
  onDelete: () => void
}) {
  const [renaming, setRenaming] = useState<string | null>(null)

  return (
    <div className="group-header">
      <button type="button" className="chevron" onClick={onToggle} title={group.collapsed ? '展开' : '折叠'}>
        {group.collapsed ? '▸' : '▾'}
      </button>
      {renaming !== null ? (
        <input
          autoFocus
          className="group-rename"
          value={renaming}
          onChange={(event) => setRenaming(event.target.value)}
          onBlur={() => {
            onRename(renaming)
            setRenaming(null)
          }}
          onKeyDown={(event) => {
            event.stopPropagation()
            if (event.key === 'Enter') {
              onRename(renaming)
              setRenaming(null)
            }
            if (event.key === 'Escape') setRenaming(null)
          }}
        />
      ) : (
        <span className="group-title" onDoubleClick={() => setRenaming(title)} title="双击重命名">
          {title}
        </span>
      )}
      <span className="group-count">{group.items.length} 项</span>
      <span className="group-actions">
        <button
          type="button"
          className="ghost-btn sort-btn"
          onClick={onSortByPosition}
          title="按答案在 PDF 中的位置（页码 → 上到下 → 左到右）重新编号"
        >
          ⇅ 按位置整理
        </button>
        {isCurrent ? (
          <span className="current-badge">当前组</span>
        ) : (
          <button type="button" className="ghost-btn" onClick={onContinue}>
            继续答题
          </button>
        )}
        <button type="button" className="icon-btn icon-btn-danger" onClick={onDelete} title="删除整组">
          删组
        </button>
      </span>
    </div>
  )
}
