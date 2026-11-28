import type { SupabaseClient } from '@supabase/supabase-js'
import { ConditionsSchema, isMissingProjectSchema, type ProjectConditions } from './conditions'
import { questionFor } from './question'
import type { Trigger } from '@/lib/permit-engine/evaluate'
import type { PermitItem } from './permits'

export interface LoadedProject {
  id: string
  name: string
  description: string | null
  project_type: string | null
  status: string
  updated_at: string
}

export interface LoadedPermit extends PermitItem {
  references: string[]
}

export interface ProjectView {
  setupRequired: boolean
  missing: boolean
  project: LoadedProject | null
  conditions: ProjectConditions | null
  permits: LoadedPermit[]
  error: string | null
}

function one<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null
  return value ?? null
}

export async function loadProjectView(db: SupabaseClient, projectId: string, userId: string): Promise<ProjectView> {
  const empty: ProjectView = {
    setupRequired: false,
    missing: false,
    project: null,
    conditions: null,
    permits: [],
    error: null,
  }

  const { data: project, error } = await db
    .from('projects')
    .select('id, name, description, project_type, status, updated_at')
    .eq('id', projectId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) {
    if (isMissingProjectSchema(error)) return { ...empty, setupRequired: true }
    return { ...empty, error: error.message }
  }
  if (!project) return { ...empty, missing: true }

  const [{ data: cond }, { data: permitRows, error: permitError }] = await Promise.all([
    db
      .from('project_conditions')
      .select('conditions')
      .eq('project_id', projectId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('project_permits')
      .select('id, triggers, status, notes, legal_topics(title, category), permit_rules(rationale, reference_ids)')
      .eq('project_id', projectId)
      .order('created_at', { ascending: true }),
  ])
  if (permitError) return { ...empty, project: project as LoadedProject, error: permitError.message }

  const parsed = ConditionsSchema.safeParse(cond?.conditions)
  const conditions = parsed.success ? parsed.data : null

  const raw = (permitRows ?? []) as Array<{
    id: string
    triggers: Trigger
    status: PermitItem['status']
    notes: string | null
    legal_topics: { title: string; category: string } | { title: string; category: string }[] | null
    permit_rules: { rationale: string; reference_ids: string[] } | { rationale: string; reference_ids: string[] }[] | null
  }>

  const refIds = new Set<string>()
  for (const row of raw) {
    for (const id of one(row.permit_rules)?.reference_ids ?? []) refIds.add(id)
  }

  const refLabel = new Map<string, string>()
  if (refIds.size) {
    const { data: refs } = await db
      .from('legal_references')
      .select('id, law_name, article_ref')
      .in('id', Array.from(refIds))
    for (const ref of refs ?? []) {
      refLabel.set(ref.id, `${ref.law_name} ${ref.article_ref ?? ''}`.trim())
    }
  }

  const permits: LoadedPermit[] = raw.map((row) => {
    const topic = one(row.legal_topics)
    const rule = one(row.permit_rules)
    const title = topic?.title ?? '항목'
    const rationale = rule?.rationale ?? null
    return {
      id: row.id,
      title,
      category: topic?.category ?? '',
      triggers: row.triggers,
      status: row.status,
      notes: row.notes,
      rationale,
      askHref: conditions
        ? `/dashboard?q=${encodeURIComponent(
            questionFor({ projectName: project.name, conditions, topicTitle: title, rationale })
          )}`
        : '/dashboard',
      references: (rule?.reference_ids ?? []).map((id) => refLabel.get(id) ?? '').filter(Boolean),
    }
  })

  return { setupRequired: false, missing: false, project: project as LoadedProject, conditions, permits, error: null }
}
