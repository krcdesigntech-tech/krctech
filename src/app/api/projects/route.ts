import { NextRequest, NextResponse } from 'next/server'
import { ProjectWriteSchema } from '@/lib/projects/conditions'
import { rebuildChecklist } from '@/lib/projects/checklist'
import { adminDb, dbError, requireUser } from '@/lib/projects/guard'

/** GET /api/projects — 내 사업 목록 */
export async function GET() {
  const gate = await requireUser()
  if (!gate.user) return gate.response
  const db = adminDb()

  const { data, error } = await db
    .from('projects')
    .select('id, name, project_type, status, updated_at')
    .eq('user_id', gate.user.id)
    .order('updated_at', { ascending: false })
  if (error) return dbError(error)

  const projects = data ?? []
  const ids = projects.map((p) => p.id as string)
  const counts = new Map<string, { mandatory: number; open: number }>()
  if (ids.length) {
    const { data: permits, error: permitError } = await db
      .from('project_permits')
      .select('project_id, triggers, status')
      .in('project_id', ids)
    if (permitError) return dbError(permitError)
    for (const row of permits ?? []) {
      if (row.status === 'not_applicable' || row.status === 'completed') continue
      const cur = counts.get(row.project_id) ?? { mandatory: 0, open: 0 }
      cur.open += 1
      if (row.triggers === 'mandatory') cur.mandatory += 1
      counts.set(row.project_id, cur)
    }
  }

  return NextResponse.json({
    projects: projects.map((p) => ({
      ...p,
      openCount: counts.get(p.id)?.open ?? 0,
      mandatoryCount: counts.get(p.id)?.mandatory ?? 0,
    })),
  })
}

/** POST /api/projects — 사업 등록 후 바로 판정 */
export async function POST(request: NextRequest) {
  const gate = await requireUser()
  if (!gate.user) return gate.response

  const parsed = ProjectWriteSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json({ error: '사업 이름과 조건을 확인해 주세요.' }, { status: 400 })
  }

  const db = adminDb()
  const { name, description, conditions } = parsed.data
  const { data: created, error } = await db
    .from('projects')
    .insert({
      user_id: gate.user.id,
      name,
      description: description || null,
      project_type: conditions.project_type,
      status: 'active',
    })
    .select('id')
    .single()
  if (error) return dbError(error)

  const { error: condError } = await db.from('project_conditions').insert({
    project_id: created.id,
    conditions,
  })
  if (condError) return dbError(condError)

  try {
    const result = await rebuildChecklist(db, created.id, conditions)
    return NextResponse.json({ id: created.id, ...result }, { status: 201 })
  } catch (e) {
    return NextResponse.json({ id: created.id, error: (e as Error).message }, { status: 201 })
  }
}
