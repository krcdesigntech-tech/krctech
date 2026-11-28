'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { TRIGGER_LABEL, type Trigger } from '@/lib/permit-engine/evaluate'

export interface RuleRow {
  id: string
  topicTitle: string
  ruleKey: string
  triggers: Trigger
  rationale: string
  conditionText: string
  active: boolean
  reviewed: boolean
}

export interface TopicOption {
  id: string
  title: string
  category: string
}

export function PermitRulesManager({ topics, rules }: { topics: TopicOption[]; rules: RuleRow[] }) {
  const router = useRouter()
  const [topicId, setTopicId] = useState(topics[0]?.id ?? '')
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function run(key: string, url: string, method: 'POST' | 'PATCH', body: unknown) {
    setBusy(key)
    setError(null)
    setMessage(null)
    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? '처리하지 못했습니다.')
        return
      }
      if (typeof data.inserted === 'number') {
        setMessage(`초안 ${data.inserted}건을 넣었습니다. 확인 전에는 판정에 쓰이지 않습니다.`)
      } else {
        setMessage('반영했습니다.')
      }
      router.refresh()
    } catch {
      setError('처리하지 못했습니다.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-gray-200 bg-white p-4 space-y-3">
        <h2 className="text-base font-bold text-gray-900">초안</h2>
        <p className="text-sm text-gray-600">
          초안은 꺼진 상태로 저장됩니다. 법령을 확인한 뒤에만 확인을 누르세요. 확인된 규칙만 사업 체크리스트에 나옵니다.
        </p>
        <label className="flex flex-col gap-1.5 text-sm font-medium text-gray-700">
          주제
          <select
            className="h-10 rounded-btn border border-gray-200 bg-white px-3 text-sm"
            value={topicId}
            onChange={(e) => setTopicId(e.target.value)}
          >
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.category} · {topic.title}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={!topicId}
            loading={busy === 'draft'}
            onClick={() => run('draft', '/api/admin/permit-rules/draft', 'POST', { topic_id: topicId })}
          >
            이 주제의 AI 초안
          </Button>
          <Button
            type="button"
            variant="secondary"
            loading={busy === 'starters'}
            onClick={() => run('starters', '/api/admin/permit-rules/starters', 'POST', {})}
          >
            제목에 맞는 초안 넣기
          </Button>
        </div>
      </section>

      {message && <p className="text-sm text-gray-800">{message}</p>}
      {error && (
        <p role="alert" className="text-sm text-status-error">
          {error}
        </p>
      )}

      <ul className="space-y-3">
        {rules.length === 0 && <li className="text-sm text-gray-600">아직 규칙이 없습니다.</li>}
        {rules.map((rule) => (
          <li key={rule.id} className="rounded-lg border border-gray-200 bg-white px-4 py-4">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] font-semibold text-gray-900">{rule.topicTitle}</h3>
              <Badge variant={rule.triggers === 'mandatory' ? 'error' : rule.triggers === 'recommended' ? 'primary' : 'amber'}>
                {TRIGGER_LABEL[rule.triggers]}
              </Badge>
              <Badge variant={rule.active && rule.reviewed ? 'success' : 'default'}>
                {rule.active && rule.reviewed ? '판정에 사용' : rule.reviewed ? '꺼짐' : '초안'}
              </Badge>
            </div>
            <p className="mt-2 text-sm leading-6 text-gray-800">{rule.rationale}</p>
            <p className="mt-1 text-sm text-gray-600">조건: {rule.conditionText}</p>
            <div className="mt-3 flex gap-2">
              {!(rule.active && rule.reviewed) && (
                <Button
                  type="button"
                  size="sm"
                  loading={busy === rule.id}
                  onClick={() => run(rule.id, `/api/admin/permit-rules/${rule.id}`, 'PATCH', { action: 'confirm' })}
                >
                  확인하고 판정에 사용
                </Button>
              )}
              {rule.active && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  loading={busy === `off-${rule.id}`}
                  onClick={() => run(`off-${rule.id}`, `/api/admin/permit-rules/${rule.id}`, 'PATCH', { action: 'deactivate' })}
                >
                  판정에서 빼기
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
