import { Badge, type Tone } from './ui'
import { titleCase } from '@/lib/format'

const MAP: Record<string, Tone> = {
  draft: 'gray',
  sent: 'blue',
  viewed: 'violet',
  partial: 'amber',
  paid: 'green',
  overdue: 'red',
  void: 'gray',
  accepted: 'green',
  declined: 'red',
  converted: 'navy',
  signed: 'green',
  new: 'copper',
  contacted: 'blue',
  scheduled: 'violet',
  quoted: 'amber',
  won: 'green',
  lost: 'gray',
  spam: 'gray',
  lead: 'amber',
  active: 'blue',
  on_hold: 'gray',
  completed: 'green',
  closed: 'gray',
}

export function StatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={MAP[status] ?? 'gray'} dot>
      {titleCase(status)}
    </Badge>
  )
}

export function UrgencyBadge({ urgency }: { urgency?: string | null }) {
  if (!urgency) return null
  const tone: Tone = /emerg/i.test(urgency) ? 'red' : /urgent/i.test(urgency) ? 'amber' : 'gray'
  return <Badge tone={tone}>{urgency}</Badge>
}
