import { z } from 'zod'
import { ConditionSchema } from './condition-language'

export const DraftSchema = z.object({
  rule_key: z.string().optional(),
  triggers: z.enum(['mandatory', 'recommended', 'review_needed']),
  rationale: z.string().trim().min(4).max(500),
  condition: ConditionSchema,
})

export type RuleDraft = z.infer<typeof DraftSchema>

/** 모델이 앞뒤에 설명을 붙여도 JSON 객체 하나만 꺼낸다. */
export function extractJsonObject(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/)
  const raw = fenced ? fenced[1] : text
  const start = raw.indexOf('{')
  const end = raw.lastIndexOf('}')
  if (start < 0 || end <= start) {
    throw new Error('JSON 객체를 찾지 못했습니다.')
  }
  return JSON.parse(raw.slice(start, end + 1))
}

export function slugRuleKey(raw: string | undefined, topicId: string): string {
  const base = (raw ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48)
  return base.length >= 3 ? base : `topic_${topicId.replace(/-/g, '').slice(0, 8)}`
}
