interface BadgeProps {
  no: string
}

export function Badge({ no }: BadgeProps) {
  return <span className="answer-badge">{no}</span>
}
