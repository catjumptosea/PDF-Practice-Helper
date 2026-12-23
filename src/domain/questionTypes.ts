import type { QuestionType } from './types'

export interface TypeMeta {
  type: QuestionType
  name: string
  shortName: string
  description: string
  color: string
}

export const QUESTION_TYPES: TypeMeta[] = [
  {
    type: 'single_choice',
    name: '单选题',
    shortName: '单选',
    description: '单击只选中，双击进入编辑后按键替换，空格确认。数字 1–9/0 映射 A–I/J',
    color: '#4f6ef7',
  },
  {
    type: 'multiple_choice',
    name: '多选题',
    shortName: '多选',
    description: '单击只选中；双击编辑后输入替换，继续按键追加字母（重复字母拦截），空格确认',
    color: '#8b5cf6',
  },
  {
    type: 'true_false',
    name: '判断题',
    shortName: '判断',
    description: '单击只选中；双击编辑后按 1/Y 为对，2/N 为错，空格确认',
    color: '#0d9488',
  },
  {
    type: 'ordering',
    name: '排序题',
    shortName: '排序',
    description: '单击只选中；双击编辑后输入替换，继续按键追加数字（如 3124），重复数字提交时提示',
    color: '#d97706',
  },
  {
    type: 'short_answer',
    name: '简答题',
    shortName: '简答',
    description: '点击或拖拽生成文本框，点「完成」确认',
    color: '#db2777',
  },
]

const TYPE_META_MAP = new Map(QUESTION_TYPES.map((meta) => [meta.type, meta]))

export function getTypeMeta(type: QuestionType): TypeMeta {
  return TYPE_META_MAP.get(type) ?? QUESTION_TYPES[0]
}

export function isChoiceType(type: QuestionType): boolean {
  return type === 'single_choice' || type === 'multiple_choice'
}

export function isAccumulatingType(type: QuestionType): boolean {
  return type === 'multiple_choice' || type === 'ordering'
}
