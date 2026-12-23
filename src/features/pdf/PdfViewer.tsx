import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useSessionStore } from '../../store/useSessionStore'
import { AnswerLayer } from '../overlay/AnswerLayer'
import { clampZoom } from './adapter'
import { PdfViewContext, usePdfView, type PdfViewContextValue } from './pdfContext'
import { PdfPage, PAGE_GAP, BASE_WIDTH } from './PdfPage'
import type { PdfDoc } from './pdfjs'

interface PdfViewerProps {
  doc: PdfDoc
  pageSizes: ReadonlyArray<{ width: number; height: number }>
}

export function PdfViewer({ doc, pageSizes }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const pageRefs = useRef(new Map<number, HTMLDivElement>())
  const zoomRef = useRef(1)
  const zoomAnchor = useRef<{ page: number; ratio: number; viewportY: number } | null>(null)
  const defaultWidth = useMemo(() => {
    const widest = pageSizes.reduce((max, size) => Math.max(max, size.width), 0)
    return Math.min(BASE_WIDTH, Math.max(360, widest || BASE_WIDTH))
  }, [pageSizes])

  const [zoom, setZoomState] = useState(1)
  const [currentPage, setCurrentPage] = useState(1)
  const [range, setRange] = useState<{ start: number; end: number }>({ start: 1, end: Math.min(3, doc.numPages) })
  const deferredZoom = useDeferredValue(zoom)
  const focusRequest = useSessionStore((state) => state.focusRequest)
  zoomRef.current = zoom

  const width = Math.round(defaultWidth * deferredZoom)
  const heights = useMemo(
    () => pageSizes.map((size) => Math.round((width / size.width) * size.height)),
    [pageSizes, width],
  )

  const offsets = useMemo(() => {
    const list: number[] = []
    let offset = PAGE_GAP
    heights.forEach((height) => {
      list.push(offset)
      offset += height + PAGE_GAP
    })
    return list
  }, [heights])

  const totalHeight = offsets.length ? offsets[offsets.length - 1] + heights[heights.length - 1] + PAGE_GAP : 0

  const pageAt = useCallback(
    (offset: number): number => {
      for (let index = offsets.length - 1; index >= 0; index -= 1) {
        if (offset >= offsets[index] - 8) return index + 1
      }
      return 1
    },
    [offsets],
  )

  const scrollToPage = useCallback(
    (page: number, bbox?: { x: number; y: number } | null, options?: { force?: boolean }) => {
      const container = scrollRef.current
      if (!container || !offsets[page - 1]) return
      const pageTop = offsets[page - 1]
      const target = bbox ? pageTop + bbox.y * heights[page - 1] - 96 : pageTop - 12
      // 目标已完整可见时不滚动，避免阅读位置被无谓改变
      const viewTop = container.scrollTop
      const viewBottom = viewTop + container.clientHeight
      const visible = target >= viewTop + 24 && target <= viewBottom - 120
      if (visible && !options?.force) return
      const top = Math.max(0, target)
      container.scrollTo({ top, behavior: 'smooth' })
    },
    [offsets, heights],
  )

  const updateVisible = useCallback(() => {
    const container = scrollRef.current
    if (!container) return
    const top = container.scrollTop
    const bottom = top + container.clientHeight
    const start = Math.max(1, pageAt(top) - 1)
    const end = Math.min(doc.numPages, pageAt(bottom) + 1)
    setRange((previous) => (previous.start === start && previous.end === end ? previous : { start, end }))
    setCurrentPage(pageAt(top + container.clientHeight / 3))
  }, [doc.numPages, pageAt])

  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        updateVisible()
      })
    }
    container.addEventListener('scroll', onScroll, { passive: true })
    updateVisible()
    return () => {
      container.removeEventListener('scroll', onScroll)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [updateVisible])

  useEffect(() => {
    if (!focusRequest) return
    scrollToPage(focusRequest.page, focusRequest.bbox, { force: true })
  }, [focusRequest, scrollToPage])

  // Ctrl/⌘ + 滚轮：以指针位置为基准缩放页面
  useEffect(() => {
    const container = scrollRef.current
    if (!container) return
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const rect = container.getBoundingClientRect()
      const viewportY = Math.min(container.clientHeight, Math.max(0, event.clientY - rect.top))
      const documentY = container.scrollTop + viewportY
      const page = pageAt(documentY)
      const pageTop = offsets[page - 1] ?? 0
      const pageHeight = heights[page - 1] ?? 1
      const ratio = Math.min(1, Math.max(0, (documentY - pageTop) / pageHeight))

      const current = zoomRef.current
      const next = clampZoom(current * (event.deltaY < 0 ? 1.12 : 1 / 1.12))
      if (next === current) return
      zoomAnchor.current = { page, ratio, viewportY }
      setZoomState(next)
    }
    container.addEventListener('wheel', onWheel, { passive: false })
    return () => container.removeEventListener('wheel', onWheel)
  }, [pageAt, offsets, heights])

  // 缩放重排后，把指针下方的内容保持在原位置
  useEffect(() => {
    const anchor = zoomAnchor.current
    const container = scrollRef.current
    if (!anchor || !container) return
    zoomAnchor.current = null
    const pageTop = offsets[anchor.page - 1]
    const pageHeight = heights[anchor.page - 1]
    if (pageTop === undefined || pageHeight === undefined) return
    const target = pageTop + anchor.ratio * pageHeight - anchor.viewportY
    container.scrollTop = Math.max(0, target)
  }, [width, offsets, heights])

  const api: PdfViewContextValue = useMemo(
    () => ({
      zoom,
      pageCount: doc.numPages,
      currentPage,
      fitWidth: () => setZoomState(1),
      zoomIn: () => setZoomState((value) => clampZoom(value + 0.15)),
      zoomOut: () => setZoomState((value) => clampZoom(value - 0.15)),
      setZoom: (value: number) => setZoomState(clampZoom(value)),
      getPageSize: (page: number) => {
        const size = pageSizes[page - 1]
        if (!size) return null
        return { width, height: Math.round((width / size.width) * size.height) }
      },
      getCurrentPage: () => currentPage,
      scrollTo: (page, bbox) => scrollToPage(page, bbox),
    }),
    [zoom, doc.numPages, currentPage, pageSizes, width, scrollToPage],
  )

  const pages = []
  for (let page = range.start; page <= range.end; page += 1) {
    const size = pageSizes[page - 1]
    if (!size) continue
    pages.push(
      <div
        key={page}
        className="pdf-page"
        data-page={page}
        style={{
          width,
          height: heights[page - 1],
          top: offsets[page - 1],
          left: '50%',
          marginLeft: -width / 2,
        }}
        ref={(node) => {
          if (node) pageRefs.current.set(page, node)
          else pageRefs.current.delete(page)
        }}
      >
        <PdfPage doc={doc} pageNumber={page} width={width} height={heights[page - 1]} />
        <AnswerLayer page={page} width={width} height={heights[page - 1]} />
        <span className="pdf-page-number">{page}</span>
      </div>,
    )
  }

  return (
    <PdfViewContext.Provider value={api}>
      <PdfZoomBar />
      <div className="pdf-scroll" ref={scrollRef}>
        <div className="pdf-virtual" style={{ height: totalHeight, minWidth: width + 56 }}>
          {pages}
        </div>
      </div>
    </PdfViewContext.Provider>
  )
}

export function PdfZoomBar() {
  const view = usePdfView()
  return (
    <div className="pdf-zoom-bar">
      <div className="zoom-controls">
        <button type="button" onClick={view.zoomOut} title="缩小">
          −
        </button>
        <button type="button" className="zoom-value" onClick={view.fitWidth} title="恢复适应宽度">
          {Math.round(view.zoom * 100)}%
        </button>
        <button type="button" onClick={view.zoomIn} title="放大">
          ＋
        </button>
      </div>
      <span className="page-indicator">
        {view.currentPage} / {view.pageCount}
      </span>
    </div>
  )
}
