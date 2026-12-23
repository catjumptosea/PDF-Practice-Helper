import { useEffect, useRef, useState } from 'react'
import { QUESTION_TYPES, getTypeMeta } from '../../domain/questionTypes'
import { mappingHint } from '../../domain/validation'
import { useSessionStore } from '../../store/useSessionStore'
import { AnswerTable } from './AnswerTable'

interface SidebarProps {
  width: number
  onWidthChange: (width: number) => void
  onClose: () => void
}

const MIN_WIDTH = 320

export function Sidebar({ width, onWidthChange, onClose }: SidebarProps) {
  const session = useSessionStore((state) => state.session)
  const addGroup = useSessionStore((state) => state.addGroup)
  const [showHelp, setShowHelp] = useState(false)
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null)

  const currentGroup = session?.groups.find((group) => group.id === session.currentGroupId) ?? null
  const currentMeta = currentGroup ? getTypeMeta(currentGroup.type) : null

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      if (!dragRef.current) return
      const max = Math.min(window.innerWidth - 480, 640)
      const next = Math.min(max, Math.max(MIN_WIDTH, dragRef.current.startWidth + (dragRef.current.startX - event.clientX)))
      onWidthChange(next)
    }
    const onUp = () => {
      dragRef.current = null
      document.body.classList.remove('is-resizing')
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
  }, [onWidthChange])

  return (
    <aside className="sidebar" style={{ width }}>
      <div
        className="sidebar-resizer"
        onPointerDown={(event) => {
          dragRef.current = { startX: event.clientX, startWidth: width }
          document.body.classList.add('is-resizing')
        }}
        title="拖动调整宽度"
      />
      <div className="sidebar-head">
        <div>
          <h2>刷题助手</h2>
          <p className="sidebar-sub" title={session?.pdfName}>
            {session?.pdfName ?? '未打开 PDF'}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onClose} title="收起侧边栏">
          收起
        </button>
      </div>

      <section className="type-section">
        <div className="section-title">
          选择题型新建分组
          <button type="button" className="ghost-btn" onClick={() => setShowHelp((value) => !value)}>
            {showHelp ? '收起说明' : '快捷键说明'}
          </button>
        </div>
        <div className="type-grid">
          {QUESTION_TYPES.map((meta) => (
            <button
              key={meta.type}
              type="button"
              className={`type-btn ${currentGroup?.type === meta.type ? 'is-active' : ''}`}
              style={{ ['--type-color' as string]: meta.color }}
              onClick={() => addGroup(meta.type)}
              title={meta.description}
            >
              <span className="type-dot" />
              {meta.name}
              <span className="type-plus">＋</span>
            </button>
          ))}
        </div>
        <div className="current-status">
          {currentGroup ? (
            <>
              <span className="status-dot" style={{ background: currentMeta?.color }} />
              当前组：<strong>{session?.groups.findIndex((group) => group.id === currentGroup.id)! + 1}. </strong>
              {currentGroup.label}
              <span className="status-tip">点击 PDF 位置开始作答</span>
            </>
          ) : (
            <span className="status-tip">尚未创建分组，点击上方题型开始</span>
          )}
        </div>
        {showHelp && (
          <div className="help-box">
            {QUESTION_TYPES.filter((meta) => meta.type !== 'short_answer').map((meta) => (
              <div key={meta.type} className="help-row">
                <strong>{meta.name}</strong>
                <span>{meta.description}</span>
                <em>{mappingHint(meta.type)}</em>
              </div>
            ))}
            <div className="help-row">
              <strong>表格</strong>
              <span>单击跳转，双击编辑；悬停行间可插入，Delete 删除</span>
            </div>
          </div>
        )}
      </section>

      <section className="table-section">
        <AnswerTable />
      </section>
    </aside>
  )
}
