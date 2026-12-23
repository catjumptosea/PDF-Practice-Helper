import { useEffect, useRef, useState } from 'react'
import type { PDFPageProxy } from 'pdfjs-dist'

export const PAGE_GAP = 16
export const BASE_WIDTH = 720

interface PdfPageProps {
  doc: import('./pdfjs').PdfDoc
  pageNumber: number
  width: number
  height: number
  onRendered?: (page: number) => void
}

export function PdfPage({ doc, pageNumber, width, height, onRendered }: PdfPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [ready, setReady] = useState(false)
  const [pixelRatio, setPixelRatio] = useState(() =>
    typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 2),
  )

  useEffect(() => {
    const update = () => setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  useEffect(() => {
    let cancelled = false
    let renderTask: { cancel: () => void; promise: Promise<void> } | null = null
    let page: PDFPageProxy | null = null
    setReady(false)

    doc.getPage(pageNumber).then((loadedPage) => {
      if (cancelled) return
      page = loadedPage
      const viewport = loadedPage.getViewport({ scale: 1 })
      const scale = width / viewport.width
      const scaled = loadedPage.getViewport({ scale })
      const canvas = canvasRef.current
      if (!canvas) return
      const outputScale = pixelRatio
      canvas.width = Math.floor(scaled.width * outputScale)
      canvas.height = Math.floor(scaled.height * outputScale)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      const context = canvas.getContext('2d')
      if (!context) return
      const task = loadedPage.render({
        canvas,
        canvasContext: context,
        viewport: scaled,
        transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
      })
      renderTask = task
      task.promise
        .then(() => {
          if (!cancelled) {
            setReady(true)
            onRendered?.(pageNumber)
          }
        })
        .catch(() => {
          // 取消渲染属正常流程
        })
    })

    return () => {
      cancelled = true
      renderTask?.cancel()
      page?.cleanup()
    }
    // 只依赖页码与宽度，高度随宽度变化
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, pageNumber, Math.round(width), pixelRatio])

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pdf-canvas"
        style={{ width, height, opacity: ready ? 1 : 0.35 }}
      />
      {!ready && <div className="pdf-page-loading">第 {pageNumber} 页加载中…</div>}
    </>
  )
}
