export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { Header } from '@/components/layout/Header'
import { PermitRulesManager, type RuleRow, type TopicOption } from '@/components/admin/PermitRulesManager'
import { ConditionSchema } from '@/lib/permit-engine/condition-language'
import { describeCondition, type Trigger } from '@/lib/permit-engine/evaluate'
import { isMissingProjectSchema } from '@/lib/projects/conditions'
import { getCurrentProfile, getCurrentUser } from '@/lib/supabase/auth'
import { createAdminClient } from '@/lib/supabase/admin'

export default async function PermitRulesPage() {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  const profile = await getCurrentProfile()
  if (profile?.role !== 'admin') redirect('/projects')

  const db = createAdminClient()
  const [{ data: topics, error: topicError }, { data: rules, error: ruleError }] = await Promise.all([
    db.from('legal_topics').select('id, title, category, ord').order('ord', { ascending: true }),
    db
      .from('permit_rules')
      .select('id, rule_key, condition, triggers, rationale, active, reviewed_at, legal_topics(title)')
      .order('created_at', { ascending: false }),
  ])

  const setupRequired = Boolean(ruleError && isMissingProjectSchema(ruleError))
  const topicOptions: TopicOption[] = (topics ?? []).map((topic) => ({
    id: topic.id,
    title: topic.title,
    category: topic.category,
  }))

  const rows: RuleRow[] = setupRequired
    ? []
    : (rules ?? []).map((rule) => {
        const topic = Array.isArray(rule.legal_topics) ? rule.legal_topics[0] : rule.legal_topics
        const parsed = ConditionSchema.safeParse(rule.condition)
        return {
          id: rule.id,
          topicTitle: topic?.title ?? '주제 없음',
          ruleKey: rule.rule_key,
          triggers: rule.triggers as Trigger,
          rationale: rule.rationale,
          conditionText: parsed.success ? describeCondition(parsed.data) : '조건을 읽지 못했습니다.',
          active: rule.active,
          reviewed: Boolean(rule.reviewed_at),
        }
      })

  return (
    <div>
      <Header title="인허가 규칙" subtitle="확인한 규칙만 사업 체크리스트 판정에 쓰입니다" />
      <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 space-y-4">
        {setupRequired && (
          <p className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-gray-800">
            운영 데이터베이스에 규칙 테이블이 없습니다. 00020 마이그레이션을 적용해야 합니다.
          </p>
        )}
        {topicError && <p className="text-sm text-status-error">{topicError.message}</p>}
        {ruleError && !setupRequired && <p className="text-sm text-status-error">{ruleError.message}</p>}
        {!setupRequired && <PermitRulesManager topics={topicOptions} rules={rows} />}
      </div>
    </div>
  )
}
