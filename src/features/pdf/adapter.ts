import type { BBox } from '../../domain/types'

export interface PageSize {
  width: number
  height: number
}

/**
 * PDF 视图适配器：作答层只依赖这组接口。
 * 当前实现是 PDF.js；后续若嵌入其他阅读器，只需再实现一份。
 */
export interface PdfAdapter {
  getPageSize(page: number): PageSize | null
  getCurrentPage(): number
  scrollTo(page: number, bbox?: BBox | null): void
}

export function clientPointToBBox(
  point: { clientX: number; clientY: number },
  rect: DOMRect,
): BBox {
  const x = Math.min(1, Math.max(0, (point.clientX - rect.left) / rect.width))
  const y = Math.min(1, Math.max(0, (point.clientY - rect.top) / rect.height))
  return { x, y, width: 0, height: 0 }
}

export function bboxToStyle(bbox: BBox): { left: string; top: string } {
  return { left: `${bbox.x * 100}%`, top: `${bbox.y * 100}%` }
}

export function clampZoom(value: number): number {
  return Math.min(3, Math.max(0.5, Math.round(value * 100) / 100))
}
