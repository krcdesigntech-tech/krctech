import { NextResponse } from 'next/server'
import { describeCondition } from '@/lib/permit-engine/evaluate'
import { ConditionSchema } from '@/lib/permit-engine/condition-language'
import { adminDb, dbError, requireAdmin } from '@/lib/projects/guard'

/** GET /api/admin/permit-rules — 규칙과 주제 */
export async function GET() {
  const gate = await requireAdmin()
  if (!gate.user) return gate.response
  const db = adminDb()

  const [{ data: topics, error: topicError }, { data: rules, error: ruleError }] = await Promise.all([
    db.from('legal_topics').select('id, title, category, ord').order('ord', { ascending: true }),
    db
      .from('permit_rules')
      .select('id, topic_id, rule_key, condition, triggers, rationale, active, reviewed_at, authored_by, created_at, legal_topics(title)')
      .order('created_at', { ascending: false }),
  ])
  if (topicError) return NextResponse.json({ error: topicError.message }, { status: 500 })
  if (ruleError) return dbError(ruleError)

  return NextResponse.json({
    topics: topics ?? [],
    rules: (rules ?? []).map((rule) => {
      const parsed = ConditionSchema.safeParse(rule.condition)
      return {
        ...rule,
        conditionText: parsed.success ? describeCondition(parsed.data) : '조건을 읽지 못했습니다.',
      }
    }),
  })
}
