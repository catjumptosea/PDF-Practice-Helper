import { useState } from 'react'

interface OpenScreenProps {
  onOpen: (file: File) => Promise<void>
  recent: number
  busy: boolean
  error: string | null
}

export function OpenScreen({ onOpen, recent, busy, error }: OpenScreenProps) {
  const [dragging, setDragging] = useState(false)

  const pick = (file: File | undefined) => {
    if (file) void onOpen(file)
  }

  return (
    <div className="open-screen">
      <div className="open-card">
        <div className="brand">
          <span className="brand-mark">✓</span>
          <span>PDF 刷题助手</span>
        </div>
        <h1>在 PDF 上直接答题，答案自动结构化</h1>
        <p className="open-desc">
          上传练习卷，选择题型后点击题目位置，用键盘输入答案。所有答案按「组号.项号」编号，保存在浏览器本地，随时导出。
        </p>
        <label
          className={`dropzone ${dragging ? 'is-dragging' : ''} ${busy ? 'is-busy' : ''}`}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            pick(event.dataTransfer.files[0])
          }}
        >
          <input
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(event) => {
              pick(event.target.files?.[0])
              event.target.value = ''
            }}
          />
          <span className="dropzone-icon">{busy ? '…' : '＋'}</span>
          <span className="dropzone-title">{busy ? '正在加载 PDF…' : '点击选择 PDF，或拖到这里'}</span>
          <span className="dropzone-hint">支持本地 PDF 文件；同一份文件再次打开会自动恢复答案</span>
        </label>
        {error && <div className="open-error">{error}</div>}
        {recent > 0 && <div className="open-recent">已保存 {recent} 份答卷，打开对应 PDF 即可继续</div>}
        <div className="feature-row">
          <div>
            <strong>快捷键作答</strong>
            <span>数字键 1–9/0 映射 A–J</span>
          </div>
          <div>
            <strong>表格补录</strong>
            <span>插入、编辑、删除答案行</span>
          </div>
          <div>
            <strong>本地保存</strong>
            <span>不上传，刷新不丢失</span>
          </div>
        </div>
      </div>
    </div>
  )
}
