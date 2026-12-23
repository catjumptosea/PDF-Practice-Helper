import { formatGroupTitle, formatItemNo } from '../../domain/format'
import type { Session } from '../../domain/types'

export function sessionToMarkdown(session: Session): string {
  const lines: string[] = [`# 刷题答案 · ${session.pdfName}`, '']
  session.groups.forEach((group, groupIndex) => {
    lines.push(`## ${formatGroupTitle(groupIndex, group.label)}`, '')
    if (group.items.length === 0) {
      lines.push('_（本组暂无答案）_', '')
      return
    }
    group.items.forEach((item, itemIndex) => {
      const no = formatItemNo(groupIndex, itemIndex)
      const location = item.located ? ` · 第 ${item.page} 页` : ' · 未定位'
      if (group.type === 'short_answer') {
        lines.push(`### ${no}${location}`, '', item.answer || '_（空）_', '')
      } else {
        lines.push(`- ${no}${location}：${item.answer || '（空）'}`)
      }
    })
    lines.push('')
  })
  return lines.join('\n')
}

export function downloadFile(name: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function baseFileName(session: Session): string {
  return session.pdfName.replace(/\.pdf$/i, '') || '刷题答案'
}

export function exportMarkdown(session: Session): void {
  downloadFile(`${baseFileName(session)}-答案.md`, sessionToMarkdown(session), 'text/markdown;charset=utf-8')
}

export function exportJson(session: Session): void {
  downloadFile(`${baseFileName(session)}-答案.json`, JSON.stringify(session, null, 2), 'application/json;charset=utf-8')
}
