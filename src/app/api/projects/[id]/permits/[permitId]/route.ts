import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { adminDb, dbError, ownedProject, requireUser } from '@/lib/projects/guard'

const PatchSchema = z.object({
  status: z.enum(['pending', 'in_progress', 'completed', 'not_applicable']).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
})

interface Ctx {
  params: { id: string; permitId: string }
}

export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireUser()
  if (!gate.user) return gate.response
  const parsed = PatchSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success || (!parsed.data.status && parsed.data.notes === undefined)) {
    return NextResponse.json({ error: '상태 또는 메모를 확인해 주세요.' }, { status: 400 })
  }

  const db = adminDb()
  const { project, error } = await ownedProject(db, params.id, gate.user.id)
  if (error) return dbError(error)
  if (!project) return NextResponse.json({ error: '사업을 찾지 못했습니다.' }, { status: 404 })

  const { error: updateError } = await db
    .from('project_permits')
    .update(parsed.data)
    .eq('id', params.permitId)
    .eq('project_id', params.id)
  if (updateError) return dbError(updateError)
  return NextResponse.json({ ok: true })
}
