import { NextResponse } from 'next/server'
import { STARTER_RULES } from '@/lib/permit-engine/starters'
import { adminDb, dbError, requireAdmin } from '@/lib/projects/guard'

/**
 * POST /api/admin/permit-rules/starters
 * 주제 제목에 맞는 초안을 넣는다. 이미 같은 키가 있으면 건너뛰고, 확인 전에는 판정에 쓰지 않는다.
 */
export async function POST() {
  const gate = await requireAdmin()
  if (!gate.user) return gate.response
  const db = adminDb()

  const { data: topics, error: topicError } = await db.from('legal_topics').select('id, title')
  if (topicError) return NextResponse.json({ error: topicError.message }, { status: 500 })

  const { data: existing, error: existingError } = await db.from('permit_rules').select('topic_id, rule_key')
  if (existingError) return dbError(existingError)
  const have = new Set((existing ?? []).map((row) => `${row.topic_id}:${row.rule_key}`))

  const rows = []
  for (const topic of topics ?? []) {
    for (const starter of STARTER_RULES) {
      if (!String(topic.title).includes(starter.titleIncludes)) continue
      const key = `${topic.id}:${starter.rule_key}`
      if (have.has(key)) continue
      have.add(key)
      rows.push({
        topic_id: topic.id,
        rule_key: starter.rule_key,
        condition: starter.condition,
        triggers: starter.triggers,
        rationale: starter.rationale,
        authored_by: gate.user.id,
        active: false,
      })
    }
  }

  if (!rows.length) return NextResponse.json({ inserted: 0 })
  const { error } = await db.from('permit_rules').insert(rows)
  if (error) return dbError(error)
  return NextResponse.json({ inserted: rows.length })
}
