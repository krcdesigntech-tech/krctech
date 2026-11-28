import type { SupabaseClient } from '@supabase/supabase-js'
import { factsFor, type ProjectConditions } from './conditions'
import { isConfirmedRule, matchRules, type Trigger } from '@/lib/permit-engine/evaluate'

interface StoredPermit {
  id: string
  topic_id: string
  status: string
}

interface RuleRow {
  id: string
  topic_id: string
  triggers: Trigger
  condition: unknown
  active: boolean
  reviewed_at: string | null
}

export interface RebuildResult {
  matched: number
  confirmedRules: number
  skipped: number
}

/**
 * 최신 조건으로 체크리스트를 다시 만든다.
 * 진행·완료 상태는 유지하고, 빠졌던 항목이 다시 맞으면 대기로 되돌린다.
 */
export async function rebuildChecklist(
  db: SupabaseClient,
  projectId: string,
  conditions: ProjectConditions
): Promise<RebuildResult> {
  const { data: ruleData, error: ruleError } = await db
    .from('permit_rules')
    .select('id, topic_id, triggers, condition, active, reviewed_at')
  if (ruleError) throw new Error(ruleError.message)

  const confirmed = ((ruleData ?? []) as RuleRow[]).filter(isConfirmedRule)
  const { matches, skipped } = matchRules(confirmed, factsFor(conditions))
  const matchedTopics = new Set(matches.map((m) => m.topic_id))

  const { data: existingData, error: existingError } = await db
    .from('project_permits')
    .select('id, topic_id, status')
    .eq('project_id', projectId)
  if (existingError) throw new Error(existingError.message)
  const existing = new Map(((existingData ?? []) as StoredPermit[]).map((row) => [row.topic_id, row]))

  for (const match of matches) {
    const prev = existing.get(match.topic_id)
    const status = !prev || prev.status === 'not_applicable' ? 'pending' : prev.status
    const { error } = await db.from('project_permits').upsert(
      {
        project_id: projectId,
        topic_id: match.topic_id,
        rule_id: match.rule_id,
        triggers: match.triggers,
        status,
      },
      { onConflict: 'project_id,topic_id' }
    )
    if (error) throw new Error(error.message)
  }

  for (const row of Array.from(existing.values())) {
    if (matchedTopics.has(row.topic_id) || row.status !== 'pending') continue
    const { error } = await db
      .from('project_permits')
      .update({ status: 'not_applicable' })
      .eq('id', row.id)
    if (error) throw new Error(error.message)
  }

  return { matched: matches.length, confirmedRules: confirmed.length, skipped }
}
