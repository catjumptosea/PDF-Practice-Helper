export type QuestionType =
  | 'single_choice'
  | 'multiple_choice'
  | 'true_false'
  | 'ordering'
  | 'short_answer'

export interface BBox {
  x: number
  y: number
  width: number
  height: number
}

export type ItemSource = 'page' | 'table'

export interface Item {
  id: string
  answer: string
  page: number
  bbox: BBox | null
  located: boolean
  source: ItemSource
  createdAt: number
  updatedAt: number
}

export interface Group {
  id: string
  type: QuestionType
  label: string
  collapsed: boolean
  items: Item[]
}

export interface Session {
  id: string
  schemaVersion: number
  pdfId: string
  pdfName: string
  groupSeq: number
  itemSeq: number
  currentGroupId: string | null
  groups: Group[]
  createdAt: number
  updatedAt: number
}

