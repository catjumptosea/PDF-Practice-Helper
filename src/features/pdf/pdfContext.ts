import { createContext, useContext } from 'react'
import type { PdfAdapter } from './adapter'

export interface PdfViewContextValue extends PdfAdapter {
  zoom: number
  fitWidth: () => void
  zoomIn: () => void
  zoomOut: () => void
  setZoom: (zoom: number) => void
  pageCount: number
  currentPage: number
}

export const PdfViewContext = createContext<PdfViewContextValue | null>(null)

export function usePdfView(): PdfViewContextValue {
  const value = useContext(PdfViewContext)
  if (!value) throw new Error('usePdfView 必须在 PdfViewer 内使用')
  return value
}
