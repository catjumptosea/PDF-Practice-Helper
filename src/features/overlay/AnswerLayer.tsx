import { useEffect, useMemo, useRef, useState } from 'react'
import { formatItemNo } from '../../domain/format'
import { getTypeMeta } from '../../domain/questionTypes'
import type { BBox, Group, Item } from '../../domain/types'
import { Badge } from '../answering/Badge'
import { EntryChip } from '../answering/EntryChip'
import { useEntryKeys } from '../answering/useEntryKeys'
import { clientPointToBBox } from '../pdf/adapter'
import { useSessionStore } from '../../store/useSessionStore'
import { ShortTextBox } from './ShortTextBox'

interface AnswerLayerProps {
  page: number
  width: number
  height: number
}

interface PageItem {
  group: Group
  groupIndex: number
  item: Item
  itemIndex: number
}

interface DragState {
  kind: 'create' | 'move' | 'resize'
  startX: number
  startY: number
  originX: number
  originY: number
  base: BBox
  itemId?: string
  moved?: boolean
}

const DEFAULT_SHORT_SIZE = { width: 0.42, height: 0.14 }
const CLICK_MOVE_THRESHOLD = 0.006
// 与浏览器默认双击间隔一致：单击选中延迟到此窗口结束再生效，期间出现双击则直接进入编辑
const DOUBLE_CLICK_WINDOW = 400

function clampBox(box: BBox): BBox {
  const width = Math.min(1, Math.max(0.04, box.width))
  const height = Math.min(1, Math.max(0.02, box.height))
  return {
    x: Math.min(1 - width, Math.max(0, box.x)),
    y: Math.min(1 - height, Math.max(0, box.y)),
    width,
    height,
  }
}

export function AnswerLayer({ page, width, height }: AnswerLayerProps) {
  const layerRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const dragBoxRef = useRef<BBox | null>(null)
  const suppressClickRef = useRef(0)
  const interactionCount = useRef(0)
  // 双击识别：单击挂起一个双击窗口；期间同一条答案的第二次点击或原生 dblclick 都视为双击
  const clickGestureRef = useRef<{ itemId: string; timer: number } | null>(null)
  const lastClickRef = useRef<{ itemId: string; at: number } | null>(null)
  const [dragBox, setDragBox] = useState<BBox | null>(null)
  const [editBuffer, setEditBuffer] = useState<string | null>(null)
  // 双击进入编辑后的下一次输入应从空缓冲开始（替换）；之后继续按键则在本次编辑内容上追加
  const editFreshRef = useRef(false)
  // 编辑态由 store 保存：多页作答层各有一份实例，状态必须跨实例同源，否则键盘监听会读到旧缓冲
  const editingItemId2 = useSessionStore((state) => state.editingItemId2)
  const [shortDraft, setShortDraft] = useState<{ itemId?: string; bbox: BBox; text: string } | null>(null)
  const [showDebug, setShowDebug] = useState(false)
  const [debugPoint, setDebugPoint] = useState<BBox | null>(null)
  const [mappingOn, setMappingOn] = useState(true)

  const session = useSessionStore((state) => state.session)
  const pending = useSessionStore((state) => state.pending)
  const activeItemId = useSessionStore((state) => state.activeItemId)
  const flashItemId = useSessionStore((state) => state.flashItemId)
  const pendingLocationItemId = useSessionStore((state) => state.pendingLocationItemId)
  const setPending = useSessionStore((state) => state.setPending)
  const commitPending = useSessionStore((state) => state.commitPending)
  const commitItemEntry = useSessionStore((state) => state.commitItemEntry)
  const setActiveItem = useSessionStore((state) => state.setActiveItem)
  const placePendingItem = useSessionStore((state) => state.placePendingItem)
  const relocateItem = useSessionStore((state) => state.relocateItem)
  const updateItem = useSessionStore((state) => state.updateItem)
  const flash = useSessionStore((state) => state.flash)
  const notify = useSessionStore((state) => state.notify)

  const pageItems = useMemo(() => {
    if (!session) return [] as PageItem[]
    const list: PageItem[] = []
    session.groups.forEach((group, groupIndex) => {
      group.items.forEach((item, itemIndex) => {
        if (item.located && item.page === page && item.bbox) list.push({ group, groupIndex, item, itemIndex })
      })
    })
    return list
  }, [session, page])

  const currentGroup = session?.groups.find((group) => group.id === session.currentGroupId) ?? null
  const active = useMemo(() => {
    if (!session || !activeItemId) return null
    for (let groupIndex = 0; groupIndex < session.groups.length; groupIndex += 1) {
      const group = session.groups[groupIndex]
      const itemIndex = group.items.findIndex((item) => item.id === activeItemId)
      if (itemIndex >= 0) return { group, groupIndex, item: group.items[itemIndex], itemIndex }
    }
    return null
  }, [session, activeItemId])
  const pendingOnPage = pending && pending.page === page ? pending : null
  const activeInEdit = activeItemId !== null && editingItemId2 === activeItemId

  useEffect(() => {
    setEditBuffer(active ? active.item.answer : null)
  }, [active?.item.id, active?.item.answer])

  useEffect(() => {
    // 只有双击进入编辑后才同步草稿；单击选中不会改动答案
    if (active && activeInEdit && editBuffer !== null) {
      useSessionStore.getState().setEditingDraft(active.item.id, editBuffer)
    } else if (!activeInEdit) {
      useSessionStore.getState().setEditingDraft(null, null)
    }
  }, [active, activeInEdit, editBuffer])

  const buffer = pendingOnPage ? pendingOnPage.answer : activeInEdit && editFreshRef.current ? '' : editBuffer ?? ''

  useEffect(() => {
    dragBoxRef.current = dragBox
  }, [dragBox])

  useEffect(() => () => {
    if (clickGestureRef.current) window.clearTimeout(clickGestureRef.current.timer)
  }, [])


  const localPoint = (event: { clientX: number; clientY: number }): { x: number; y: number } | null => {
    const layer = layerRef.current
    if (!layer) return null
    const rect = layer.getBoundingClientRect()
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    }
  }

  const applyDrag = (drag: DragState, point: { x: number; y: number }): BBox => {
    const dx = point.x - drag.originX
    const dy = point.y - drag.originY
    if (drag.kind === 'create') {
      return { x: Math.min(drag.originX, point.x), y: Math.min(drag.originY, point.y), width: Math.abs(dx), height: Math.abs(dy) }
    }
    if (drag.kind === 'move') return { ...drag.base, x: drag.base.x + dx, y: drag.base.y + dy }
    return { ...drag.base, width: drag.base.width + dx, height: drag.base.height + dy }
  }

  const finishDrag = () => {
    const drag = dragRef.current
    dragRef.current = null
    const box = dragBoxRef.current
    setDragBox(null)
    dragBoxRef.current = null
    if (!drag) return
    // 只有真正发生了拖动才抑制随后的 click，普通点击不能被吞掉
    if (drag.moved) suppressClickRef.current = Date.now()

    if (drag.kind === 'create') {
      if (!drag.moved) {
        // 未移动：交给 click 事件按正常流程处理
        return
      }
      if (!box || (box.width < 0.03 && box.height < 0.02)) {
        beginCreate({ x: drag.startX, y: drag.startY, width: 0, height: 0 })
        return
      }
      if (currentGroup?.type === 'short_answer') openShortDraft(box)
      else beginCreate({ x: box.x, y: box.y, width: 0, height: 0 })
      return
    }

    if (!box || !drag.itemId) return
    const liveSession = useSessionStore.getState().session
    const item = liveSession?.groups.flatMap((group) => group.items).find((candidate) => candidate.id === drag.itemId)
    if (!item) return
    const moved =
      Math.abs(box.x - (item.bbox?.x ?? 0)) > CLICK_MOVE_THRESHOLD ||
      Math.abs(box.y - (item.bbox?.y ?? 0)) > CLICK_MOVE_THRESHOLD ||
      Math.abs(box.width - (item.bbox?.width ?? 0)) > CLICK_MOVE_THRESHOLD ||
      Math.abs(box.height - (item.bbox?.height ?? 0)) > CLICK_MOVE_THRESHOLD
    if (moved) relocateItem(drag.itemId, page, clampBox(box))
  }

  useEffect(() => {
    const scrollHosts = Array.from(document.querySelectorAll<HTMLElement>('.pdf-scroll, .table-section, .sidebar'))
    scrollHosts.forEach((host) => {
      host.style.overscrollBehavior = dragBox ? 'none' : ''
      host.style.touchAction = dragBox ? 'none' : ''
    })
    return () => {
      scrollHosts.forEach((host) => {
        host.style.overscrollBehavior = ''
        host.style.touchAction = ''
      })
    }
  }, [dragBox])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const drag = dragRef.current
      if (!drag) return
      event.preventDefault()
      const point = localPoint(event)
      if (!point) return
      const next = applyDrag(drag, point)
      drag.moved = true
      dragBoxRef.current = drag.kind === 'create' ? next : clampBox(next)
      setDragBox(dragBoxRef.current)
    }
    const onUp = () => {
      if (dragRef.current) finishDrag()
    }
    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    const onTouchMove = (event: TouchEvent) => {
      if (dragRef.current) event.preventDefault()
    }
    window.addEventListener('touchmove', onTouchMove, { passive: false })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('touchmove', onTouchMove)
    }
  })

  useEntryKeys({
    active:
      !shortDraft &&
      (Boolean(pendingOnPage) || Boolean(active && active.group.type !== 'short_answer' && activeInEdit)),
    type: pendingOnPage ? currentGroup?.type ?? 'single_choice' : active?.group.type ?? 'single_choice',
    buffer,
    useNumberMapping: mappingOn,
    onChange: (value) => {
      interactionCount.current += 1
      editFreshRef.current = false
      if (pendingOnPage) setPending({ ...pendingOnPage, answer: value })
      else if (active) setEditBuffer(value)
    },
    onDuplicate: (message) => notify(message, 'error'),
    onConfirm: () => {
      interactionCount.current += 1
      if (pendingOnPage) commitPending()
      else if (active && editBuffer !== null) commitItemEntry(active.item.id, editBuffer)
    },
    onDiscard: () => {
      if (pendingOnPage) setPending(null)
      else if (active) {
        setActiveItem(null)
        setEditBuffer(null)
        useSessionStore.getState().endEditing()
      }
    },
  })

  const settlePending = () => {
    if (!pending) return
    if (pending.answer.trim()) commitPending()
    else setPending(null)
  }

  const openShortDraft = (bbox: BBox) => {
    setShortDraft({
      bbox: clampBox(
        bbox.width > 0 ? bbox : { x: bbox.x, y: bbox.y, ...DEFAULT_SHORT_SIZE },
      ),
      text: '',
    })
    setActiveItem(null)
    setPending(null)
  }

  type ClickAction =
    | { kind: 'create'; point: BBox }
    | { kind: 'commit' }
    | { kind: 'discard' }
    | { kind: 'commit-selection' }
    | { kind: 'place'; point: BBox }

  /** 根据当前状态显式推导：这次点击应该做什么（避免依赖异步的 store 读回）。 */
  const resolveClickAction = (point: BBox): ClickAction => {
    if (shortDraft) return { kind: 'commit-selection' }
    if (pendingLocationItemId) return { kind: 'place', point }
    if (pending) return pending.answer.trim() ? { kind: 'commit' } : { kind: 'discard' }
    if (active) return { kind: 'commit-selection' }
    return { kind: 'create', point }
  }

  /** 点击答案框以外的区域：确认正在编辑的答案并取消选中 */
  const commitSelection = () => {
    interactionCount.current += 1
    useSessionStore.getState().endEditing()
    if (shortDraft) {
      confirmShortDraft()
      setActiveItem(null)
      useSessionStore.getState().setCursorItem(null)
      return
    }
    const changed = active && editBuffer !== null && editBuffer !== active.item.answer
    if (active && editBuffer !== null && changed) {
      commitItemEntry(active.item.id, editBuffer)
    }
    setActiveItem(null)
    setEditBuffer(null)
    useSessionStore.getState().setCursorItem(null)
  }

  const cancelClickGesture = () => {
    if (!clickGestureRef.current) return
    window.clearTimeout(clickGestureRef.current.timer)
    clickGestureRef.current = null
  }

  /** 单击/保持按住的选中：只高亮，不进入编辑 */
  const selectItemOnly = (item: Item) => {
    const state = useSessionStore.getState()
    state.endEditing()
    if (state.activeItemId !== item.id) state.setActiveItem(item.id)
    editFreshRef.current = false
    setEditBuffer(item.answer)
  }

  /** 单击延迟到双击间隔结束后再生效，避免单击选中吞掉紧接着的双击 */
  const handleItemClick = (item: Item) => {
    // 有些环境下（拖拽层）两次点击不会合成 dblclick，这里按时间间隔兜底识别双击
    const last = lastClickRef.current
    lastClickRef.current = { itemId: item.id, at: Date.now() }
    if (last && last.itemId === item.id && Date.now() - last.at < DOUBLE_CLICK_WINDOW) {
      lastClickRef.current = null
      handleItemDoubleClick(item)
      return
    }
    cancelClickGesture()
    clickGestureRef.current = {
      itemId: item.id,
      timer: window.setTimeout(() => {
        clickGestureRef.current = null
        selectItemOnly(item)
        interactionCount.current += 1
      }, DOUBLE_CLICK_WINDOW),
    }
  }

  const handleItemDoubleClick = (item: Item) => {
    cancelClickGesture()
    settlePending()
    const state = useSessionStore.getState()
    state.setActiveItem(item.id)
    state.beginEditingItem(item.id)
    state.setEditingDraft(item.id, item.answer)
    editFreshRef.current = true
    setEditBuffer(item.answer)
    interactionCount.current += 1
  }

  const beginCreate = (point: BBox) => {
    if (!currentGroup) {
      notify('先在侧边栏选择题型，新建一个组', 'error')
      return
    }
    if (currentGroup.type === 'short_answer') openShortDraft(point)
    else setPending({ groupId: currentGroup.id, answer: '', page, bbox: point })
  }

  const handleClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current && Date.now() - suppressClickRef.current < 400) {
      suppressClickRef.current = 0
      return
    }
    suppressClickRef.current = 0
    if (event.target !== event.currentTarget) return
    // 点击「完成」按钮或文本框以外的地方时，先提交简答草稿
    const point = clientPointToBBox(event, event.currentTarget.getBoundingClientRect())
    setDebugPoint(point)
    const action = resolveClickAction(point)
    if (action.kind === 'place') placePendingItem(page, action.point)
    else if (action.kind === 'commit') commitPending()
    else if (action.kind === 'discard') {
      setPending(null)
      notify('未输入答案，已丢弃该输入点')
    } else if (action.kind === 'commit-selection') commitSelection()
    else beginCreate(action.point)
  }

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.target !== event.currentTarget) return
    if (pendingLocationItemId || pending || activeItemId) return
    if (!currentGroup) return
    const point = localPoint(event)
    if (!point) return
    dragRef.current = {
      kind: 'create',
      startX: point.x,
      startY: point.y,
      originX: point.x,
      originY: point.y,
      base: { x: point.x, y: point.y, width: 0, height: 0 },
    }
    event.preventDefault()
  }

  const startItemDrag = (itemId: string, kind: 'move' | 'resize', options?: { select?: boolean }) => (
    event: React.PointerEvent<HTMLElement>,
  ) => {
    const entry = pageItems.find((candidate) => candidate.item.id === itemId)
    if (!entry?.item.bbox) return
    const point = localPoint(event)
    const layer = layerRef.current
    if (!point || !layer) return
    event.stopPropagation()
    event.preventDefault()
    if (options?.select) setActiveItem(itemId)
    if (kind === 'move') {
      cancelClickGesture()
    }
    if (event.currentTarget instanceof HTMLElement) event.currentTarget.style.touchAction = 'none'
    dragRef.current = {
      kind,
      startX: point.x,
      startY: point.y,
      originX: point.x,
      originY: point.y,
      base: { ...entry.item.bbox },
      itemId,
    }
    dragBoxRef.current = { ...entry.item.bbox }
  }

  const confirmShortDraft = () => {
    if (!shortDraft || !currentGroup) {
      setShortDraft(null)
      return
    }
    if (shortDraft.itemId) {
      updateItem(shortDraft.itemId, shortDraft.text.trim())
      relocateItem(shortDraft.itemId, page, clampBox(shortDraft.bbox))
      setShortDraft(null)
      flash(shortDraft.itemId)
      return
    }
    if (!shortDraft.text.trim()) {
      setShortDraft(null)
      return
    }
    setShortDraft(null)
    setPending({ groupId: currentGroup.id, answer: shortDraft.text.trim(), page, bbox: clampBox(shortDraft.bbox) })
    queueMicrotask(() => useSessionStore.getState().commitPending())
  }

  if (!session) return null

  return (
    <div
      ref={layerRef}
      className={`answer-layer ${pendingLocationItemId ? 'is-placing' : ''} ${currentGroup ? '' : 'no-group'}`}
      style={{ width, height }}
      onClick={handleClick}
      onPointerDown={handlePointerDown}
    >
      <div className="layer-tools" onClick={(event) => event.stopPropagation()}>
        <button
          type="button"
          className={`tool-toggle ${mappingOn ? 'is-on' : ''}`}
          onClick={() => setMappingOn((value) => !value)}
          title="数字键快捷映射"
        >
          数字映射{mappingOn ? '✓' : ''}
        </button>
        <button
          type="button"
          className={`tool-toggle ${showDebug ? 'is-on' : ''}`}
          onClick={() => setShowDebug((value) => !value)}
          title="显示点击坐标"
        >
          坐标
        </button>
        {showDebug && debugPoint && (
          <span className="tool-debug">
            p{page} · {(debugPoint.x * 100).toFixed(1)}% , {(debugPoint.y * 100).toFixed(1)}%
          </span>
        )}
      </div>

      {pendingLocationItemId && <div className="placing-hint">待定位：在 PDF 上点击目标位置</div>}

      {pageItems.map(({ group, groupIndex, item, itemIndex }) => {
        if (!item.bbox) return null
        const box = dragBox && activeItemId === item.id && dragRef.current?.itemId === item.id ? dragBox : item.bbox
        const no = formatItemNo(groupIndex, itemIndex)
        const meta = getTypeMeta(group.type)
        const isSelected = activeItemId === item.id
        const isEditing = isSelected && group.type !== 'short_answer' && activeInEdit

        if (group.type === 'short_answer') {
          return (
            <div
              key={item.id}
              className={`short-result ${flashItemId === item.id ? 'is-flash' : ''} ${isSelected ? 'is-selected' : ''}`}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.width * 100}%`, height: `${box.height * 100}%` }}
              onClick={(event) => {
                event.stopPropagation()
                setActiveItem(item.id)
                interactionCount.current += 1
                flash(item.id)
              }}
              onDoubleClick={(event) => {
                event.stopPropagation()
                setShortDraft({ itemId: item.id, bbox: { ...item.bbox! }, text: item.answer })
              }}
              onPointerDown={startItemDrag(item.id, 'move', { select: true })}
            >
              <span className="short-answer-text">{item.answer}</span>
              <Badge no={no} />
              {isSelected && <span className="short-resize-handle" onPointerDown={startItemDrag(item.id, 'resize')} />}
            </div>
          )
        }

        return (
          <div
            key={item.id}
            className={`answer-anchor ${flashItemId === item.id ? 'is-flash' : ''} ${isSelected ? 'is-selected' : ''}`}
            style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%` }}
            onPointerDown={startItemDrag(item.id, 'move', { select: true })}
            onDoubleClick={(event) => {
              event.stopPropagation()
              handleItemDoubleClick(item)
            }}
          >
            <div
              className={`answer-anchor-body ${group.id === session.currentGroupId ? 'is-current-group' : ''}`}
              data-group-id={group.id}
              data-item-id={item.id}
              style={{ borderColor: group.id === session.currentGroupId ? meta.color : undefined }}
              onClick={(event) => {
                event.stopPropagation()
                handleItemClick(item)
              }}
            >
              <EntryChip
                type={group.type}
                value={isEditing ? editBuffer! : item.answer}
                answered
                editingExisting={isEditing}
                replaceOnType={isEditing}
              />
              <Badge no={no} />
              <span className="anchor-type-dot" style={{ background: meta.color }} />
            </div>
          </div>
        )
      })}

      {pendingOnPage && (
        <div
          className="answer-anchor is-pending"
          style={{ left: `${pendingOnPage.bbox.x * 100}%`, top: `${pendingOnPage.bbox.y * 100}%` }}
          onClick={(event) => event.stopPropagation()}
        >
          <EntryChip type={currentGroup?.type ?? 'single_choice'} value={pendingOnPage.answer} />
        </div>
      )}

      {shortDraft && (
        <div
          className="short-box"
          style={{
            left: `${shortDraft.bbox.x * 100}%`,
            top: `${shortDraft.bbox.y * 100}%`,
            width: `${shortDraft.bbox.width * 100}%`,
            height: `${shortDraft.bbox.height * 100}%`,
          }}
          onClick={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <ShortTextBox
            autoFocus
            text={shortDraft.text}
            completed={false}
            onChange={(text) => setShortDraft({ ...shortDraft, text })}
            onComplete={confirmShortDraft}
            onCancel={() => setShortDraft(null)}
          />
        </div>
      )}

      {dragBox && dragRef.current?.kind === 'create' && (
        <div
          className="drag-preview"
          style={{
            left: `${dragBox.x * 100}%`,
            top: `${dragBox.y * 100}%`,
            width: `${dragBox.width * 100}%`,
            height: `${dragBox.height * 100}%`,
          }}
        />
      )}
    </div>
  )
}
