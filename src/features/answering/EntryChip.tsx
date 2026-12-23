import { mappingHint } from '../../domain/validation'
import type { QuestionType } from '../../domain/types'

interface EntryChipProps {
  type: QuestionType
  value: string
  answered?: boolean
  editingExisting?: boolean
  replaceOnType?: boolean
}

function displayValue(type: QuestionType, value: string): string {
  if (type === 'true_false') {
    if (value === 'Y') return 'Y'
    if (value === 'N') return 'N'
  }
  return value
}

export function EntryChip({ type, value, answered, editingExisting, replaceOnType }: EntryChipProps) {
  const shown = displayValue(type, value)
  const empty = !shown
  return (
    <div className="entry-chip-wrap">
      <div
        className={`entry-chip ${answered ? 'is-answered' : 'is-pending'} ${editingExisting ? 'is-editing' : ''} ${
          replaceOnType ? 'is-replacing' : ''
        }`}
        title={answered ? '单击选中，双击编辑' : undefined}
      >
        <span className={`entry-answer ${empty ? 'is-empty' : ''}`}>{empty ? '输入答案' : shown}</span>
        {editingExisting && <span className="entry-caret" />}
      </div>
      {!answered && (
        <span className="entry-hint">
          {empty ? `空格/Enter 确认 · ${mappingHint(type)}` : '按空格或 Enter 确认'}
        </span>
      )}
    </div>
  )
}
