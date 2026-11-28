import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { adminDb, dbError, requireAdmin } from '@/lib/projects/guard'

const BodySchema = z.object({
  action: z.enum(['confirm', 'deactivate']),
})

interface Ctx {
  params: { id: string }
}

/** 확인하면 판정에 쓰고, 끄면 판정에서 뺀다. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const gate = await requireAdmin()
  if (!gate.user) return gate.response
  const parsed = BodySchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: '동작을 확인해 주세요.' }, { status: 400 })

  const db = adminDb()
  const patch =
    parsed.data.action === 'confirm'
      ? { active: true, reviewed_by: gate.user.id, reviewed_at: new Date().toISOString() }
      : { active: false }

  const { data, error } = await db
    .from('permit_rules')
    .update(patch)
    .eq('id', params.id)
    .select('id')
    .maybeSingle()
  if (error) return dbError(error)
  if (!data) return NextResponse.json({ error: '규칙을 찾지 못했습니다.' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
