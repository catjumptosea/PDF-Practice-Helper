import { useCallback, useEffect, useRef, useState } from 'react'
import { createSession, pdfStorageKey, safeParseSession } from './domain/session'
import type { Session } from './domain/types'
import { exportJson, exportMarkdown } from './features/export/exportSession'
import { OpenScreen } from './features/pdf/OpenScreen'
import { PdfViewer } from './features/pdf/PdfViewer'
import { hashPdf, loadPdf, readFileAsArrayBuffer, type PdfDoc } from './features/pdf/pdfjs'
import { Sidebar } from './features/sidebar/Sidebar'
import { persistSession, useSessionStore } from './store/useSessionStore'

interface OpenedPdf {
  key: string
  fileName: string
  doc: PdfDoc
  pageSizes: Array<{ width: number; height: number }>
}

export default function App() {
  const [opened, setOpened] = useState<OpenedPdf | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(420)
  const [recentCount, setRecentCount] = useState(0)
  const openToken = useRef(0)
  const session = useSessionStore((state) => state.session)
  const toast = useSessionStore((state) => state.toast)
  const loadSession = useSessionStore((state) => state.loadSession)
  const notify = useSessionStore((state) => state.notify)
  const cursorItemId = useSessionStore((state) => state.cursorItemId)
  const setCursorItem = useSessionStore((state) => state.setCursorItem)
  const deleteItem = useSessionStore((state) => state.deleteItem)

  useEffect(() => {
    const timer = setTimeout(() => persistSession(session), 250)
    return () => clearTimeout(timer)
  }, [session])

  useEffect(() => {
    try {
      setRecentCount(
        Object.keys(localStorage).filter((key) => key.startsWith('quiz-helper:session:')).length,
      )
    } catch {
      setRecentCount(0)
    }
  }, [opened, session])

  useEffect(() => {
    if (!cursorItemId) return
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable) return
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteItem(cursorItemId)
        notify('已删除该答案')
      }
      if (event.key === 'Escape') setCursorItem(null)
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [cursorItemId, deleteItem, notify, setCursorItem])

  const openFile = useCallback(
    async (file: File) => {
      const token = openToken.current + 1
      openToken.current = token
      setBusy(true)
      setError(null)
      try {
        const buffer = await readFileAsArrayBuffer(file)
        const key = await hashPdf(buffer)
        if (token !== openToken.current) return
        const doc = await loadPdf(buffer)
        if (token !== openToken.current) return
        const pageSizes: Array<{ width: number; height: number }> = []
        for (let page = 1; page <= doc.numPages; page += 1) {
          const pageProxy = await doc.getPage(page)
          const viewport = pageProxy.getViewport({ scale: 1 })
          pageSizes.push({ width: viewport.width, height: viewport.height })
          pageProxy.cleanup()
        }
        const stored = safeParseSession(localStorage.getItem(pdfStorageKey(key)))
        const session: Session = stored ?? createSession(key, file.name)
        loadSession({ ...session, pdfName: file.name })
        setOpened({ key, fileName: file.name, doc, pageSizes })
        setSidebarOpen(true)
      } catch (caught) {
        console.error(caught)
        setError('无法打开该 PDF，请确认文件未加密或损坏')
      } finally {
        if (token === openToken.current) setBusy(false)
      }
    },
    [loadSession],
  )

  const handleExportMarkdown = () => {
    if (!session) return
    if (session.groups.every((group) => group.items.length === 0)) {
      notify('还没有可导出的答案', 'error')
      return
    }
    exportMarkdown(session)
    notify('已导出 Markdown')
  }

  const handleExportJson = () => {
    if (!session) return
    exportJson(session)
    notify('已导出 JSON')
  }

  const resetToOpen = () => {
    setOpened(null)
    setError(null)
  }

  return (
    <div className="app">
      {opened ? (
        <div className="workspace">
          <Toolbar
            fileName={opened.fileName}
            onOpen={resetToOpen}
            onToggleSidebar={() => setSidebarOpen((value) => !value)}
            sidebarOpen={sidebarOpen}
            onExportMarkdown={handleExportMarkdown}
            onExportJson={handleExportJson}
          />
          <div className="workspace-body">
            <main className="viewer-area">
              <PdfViewer doc={opened.doc} pageSizes={opened.pageSizes} />
            </main>
            {sidebarOpen && (
              <Sidebar width={sidebarWidth} onWidthChange={setSidebarWidth} onClose={() => setSidebarOpen(false)} />
            )}
          </div>
        </div>
      ) : (
        <OpenScreen onOpen={openFile} recent={recentCount} busy={busy} error={error} />
      )}
      {toast && <div className={`toast ${toast.tone === 'error' ? 'is-error' : ''}`}>{toast.message}</div>}
    </div>
  )
}

function Toolbar({
  fileName,
  onOpen,
  onToggleSidebar,
  sidebarOpen,
  onExportMarkdown,
  onExportJson,
}: {
  fileName: string
  onOpen: () => void
  onToggleSidebar: () => void
  sidebarOpen: boolean
  onExportMarkdown: () => void
  onExportJson: () => void
}) {
  return (
    <header className="toolbar">
      <div className="toolbar-left">
        <span className="brand-mini">PDF 刷题助手</span>
        <span className="file-name" title={fileName}>
          {fileName}
        </span>
      </div>
      <div className="toolbar-right">
        <button type="button" className="toolbar-btn" onClick={onExportMarkdown}>
          导出 MD
        </button>
        <button type="button" className="toolbar-btn" onClick={onExportJson}>
          导出 JSON
        </button>
        <button type="button" className="toolbar-btn" onClick={onOpen}>
          换文件
        </button>
        <button type="button" className={`toolbar-btn is-primary ${sidebarOpen ? 'is-on' : ''}`} onClick={onToggleSidebar}>
          {sidebarOpen ? '收起侧边栏' : '刷题助手'}
        </button>
      </div>
    </header>
  )
}
