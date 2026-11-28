import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { generateText } from '@/lib/llm/openrouter'
import { FIELD_LABEL } from '@/lib/projects/conditions'
import { DraftSchema, extractJsonObject, slugRuleKey } from '@/lib/permit-engine/draft'
import { adminDb, dbError, requireAdmin } from '@/lib/projects/guard'

const BodySchema = z.object({ topic_id: z.string().uuid() })

const FIELD_HELP = Object.entries(FIELD_LABEL)
  .map(([key, label]) => `${key} (${label})`)
  .join(', ')

/**
 * POST /api/admin/permit-rules/draft
 * 주제의 근거 조문으로 규칙 초안을 만든다. active=false 로 저장한다.
 */
export async function POST(request: NextRequest) {
  const gate = await requireAdmin()
  if (!gate.user) return gate.response
  const parsedBody = BodySchema.safeParse(await request.json().catch(() => null))
  if (!parsedBody.success) return NextResponse.json({ error: '주제를 선택해 주세요.' }, { status: 400 })

  const db = adminDb()
  const { data: topic, error: topicError } = await db
    .from('legal_topics')
    .select('id, title, category, summary')
    .eq('id', parsedBody.data.topic_id)
    .maybeSingle()
  if (topicError) return NextResponse.json({ error: topicError.message }, { status: 500 })
  if (!topic) return NextResponse.json({ error: '주제를 찾지 못했습니다.' }, { status: 404 })

  const { data: refs, error: refError } = await db
    .from('legal_references')
    .select('id, law_name, article_ref, verified_at')
    .eq('topic_id', topic.id)
  if (refError) return NextResponse.json({ error: refError.message }, { status: 500 })

  const references = refs ?? []
  const verified = references.filter((ref) => ref.verified_at)
  const cited = (verified.length ? verified : references)
    .map((ref) => `${ref.law_name} ${ref.article_ref ?? ''}`.trim())
    .slice(0, 12)

  let raw = ''
  try {
    raw = await generateText(
      [
        {
          role: 'system',
          content: `당신은 조사설계 인허가 규칙 초안만 작성합니다. 확정 판정이 아닙니다.
JSON 객체 하나만 출력합니다. 설명은 붙이지 않습니다.
형식: {"rule_key":"snake_case","triggers":"mandatory|recommended|review_needed","rationale":"한두 문장","condition":{"all":[{"field":"...","op":"...","value":...}]}}
condition 은 all, any, 또는 field/op/value 입니다.
op 는 == != > >= < <= contains not_contains in not_in exists not_exists 만 씁니다.
사용할 수 있는 field: ${FIELD_HELP}
land_types 값: forest farmland river public_water park_wetland military buried_heritage heritage greenbelt urban_plan
제공된 조문 밖 법령을 만들지 마세요. 근거가 약하면 triggers 는 review_needed 입니다.
rationale 은 400자 안으로, 확인이 필요하다는 뜻을 포함합니다.`,
        },
        {
          role: 'user',
          content: `주제: ${topic.title}\n분류: ${topic.category}\n요약: ${topic.summary ?? '없음'}\n참고 조문:\n${cited.length ? cited.join('\n') : '없음'}`,
        },
      ],
      1200
    )
  } catch (e) {
    return NextResponse.json({ error: `초안을 만들지 못했습니다. ${(e as Error).message}` }, { status: 502 })
  }

  let draft
  try {
    draft = DraftSchema.parse(extractJsonObject(raw))
  } catch {
    return NextResponse.json({ error: '초안 형식이 맞지 않습니다. 다시 시도해 주세요.' }, { status: 422 })
  }

  const triggers = verified.length ? draft.triggers : 'review_needed'
  const { data: inserted, error } = await db
    .from('permit_rules')
    .insert({
      topic_id: topic.id,
      rule_key: slugRuleKey(draft.rule_key, topic.id),
      condition: draft.condition,
      triggers,
      rationale: draft.rationale,
      reference_ids: (verified.length ? verified : references).map((ref) => ref.id),
      authored_by: gate.user.id,
      active: false,
    })
    .select('id')
    .single()
  if (error) return dbError(error)
  return NextResponse.json({ id: inserted.id }, { status: 201 })
}
