import { NextRequest, NextResponse } from 'next/server'
import { ProjectWriteSchema } from '@/lib/projects/conditions'
import { rebuildChecklist } from '@/lib/projects/checklist'
import { adminDb, dbError, ownedProject, requireUser } from '@/lib/projects/guard'

interface Ctx {
  params: { id: string }
}

export async function GET(_request: NextRequest, { params }: Ctx) {
  const gate = await requireUser()
  if (!gate.user) return gate.response
  const db = adminDb()
  const { project, error } = await ownedProject(db, params.id, gate.user.id)
  if (error) return dbError(error)
  if (!project) return NextResponse.json({ error: '사업을 찾지 못했습니다.' }, { status: 404 })

  const [{ data: cond }, { data: permits, error: permitError }] = await Promise.all([
    db
      .from('project_conditions')
      .select('conditions, created_at')
      .eq('project_id', params.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from('project_permits')
      .select('id, topic_id, rule_id, triggers, status, notes, legal_topics(title, category), permit_rules(rationale, reference_ids)')
      .eq('project_id', params.id)
      .order('created_at', { ascending: true }),
  ])
  if (permitError) return dbError(permitError)
  return NextResponse.json({ project, conditions: cond?.conditions ?? null, permits: permits ?? [] })
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireUser()
  if (!gate.user) return gate.response
  const body = await request.json().catch(() => null)
  const db = adminDb()
  const { project, error } = await ownedProject(db, params.id, gate.user.id)
  if (error) return dbError(error)
  if (!project) return NextResponse.json({ error: '사업을 찾지 못했습니다.' }, { status: 404 })

  if (body && typeof body === 'object' && body.status && !body.conditions) {
    if (!['draft', 'active', 'archived'].includes(body.status)) {
      return NextResponse.json({ error: '상태를 확인해 주세요.' }, { status: 400 })
    }
    const { error: updateError } = await db.from('projects').update({ status: body.status }).eq('id', params.id)
    if (updateError) return dbError(updateError)
    return NextResponse.json({ ok: true })
  }

  const parsed = ProjectWriteSchema.safeParse(body)
  if (!parsed.success) {
    return NextResponse.json({ error: '사업 이름과 조건을 확인해 주세요.' }, { status: 400 })
  }

  const { name, description, conditions } = parsed.data
  const { error: updateError } = await db
    .from('projects')
    .update({
      name,
      description: description || null,
      project_type: conditions.project_type,
      status: project.status === 'archived' ? 'archived' : 'active',
    })
    .eq('id', params.id)
  if (updateError) return dbError(updateError)

  const { error: condError } = await db.from('project_conditions').insert({
    project_id: params.id,
    conditions,
  })
  if (condError) return dbError(condError)

  try {
    const result = await rebuildChecklist(db, params.id, conditions)
    return NextResponse.json({ id: params.id, ...result })
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 })
  }
}

export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const gate = await requireUser()
  if (!gate.user) return gate.response
  const db = adminDb()
  const { project, error } = await ownedProject(db, params.id, gate.user.id)
  if (error) return dbError(error)
  if (!project) return NextResponse.json({ error: '사업을 찾지 못했습니다.' }, { status: 404 })
  const { error: deleteError } = await db.from('projects').delete().eq('id', params.id)
  if (deleteError) return dbError(deleteError)
  return NextResponse.json({ ok: true })
}
