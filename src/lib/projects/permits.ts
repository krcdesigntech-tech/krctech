import type { Trigger } from '@/lib/permit-engine/evaluate'

export interface PermitItem {
  id: string
  title: string
  category: string
  triggers: Trigger
  status: 'pending' | 'in_progress' | 'completed' | 'not_applicable'
  notes: string | null
  rationale: string | null
  askHref: string
}
