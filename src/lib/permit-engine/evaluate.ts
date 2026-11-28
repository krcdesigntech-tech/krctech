import { ConditionSchema, type Condition, type Operator } from './condition-language'
import { FIELD_LABEL, labelValue } from '@/lib/projects/conditions'

export type Trigger = 'mandatory' | 'recommended' | 'review_needed'

export const TRIGGER_RANK: Record<Trigger, number> = {
  mandatory: 3,
  recommended: 2,
  review_needed: 1,
}

export const TRIGGER_LABEL: Record<Trigger, string> = {
  mandatory: '필수',
  recommended: '권장',
  review_needed: '검토 필요',
}

const OP_LABEL: Record<Operator, string> = {
  '==': '=',
  '!=': '≠',
  '>': '>',
  '>=': '이상',
  '<': '<',
  '<=': '이하',
  contains: '포함',
  not_contains: '제외',
  in: '해당',
  not_in: '비해당',
  exists: '있음',
  not_exists: '없음',
}

export interface RuleInput {
  id: string
  topic_id: string
  triggers: Trigger
  condition: unknown
}

export interface RuleMatch {
  rule_id: string
  topic_id: string
  triggers: Trigger
}

export type Facts = Record<string, unknown>

function isBlank(value: unknown): boolean {
  return value == null || value === ''
}

function asNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const n = Number(value)
    return Number.isFinite(n) ? n : null
  }
  return null
}

function same(actual: unknown, expected: unknown): boolean {
  const left = asNumber(actual)
  const right = asNumber(expected)
  if (left != null && right != null) return left === right
  return actual === expected
}

function contains(actual: unknown, expected: unknown): boolean {
  if (Array.isArray(actual)) return actual.some((item) => same(item, expected))
  if (typeof actual === 'string') return actual.includes(String(expected ?? ''))
  return false
}

export function matchesPredicate(actual: unknown, op: Operator, expected: unknown): boolean {
  if (op === 'exists') return !isBlank(actual)
  if (op === 'not_exists') return isBlank(actual)
  if (isBlank(actual)) return false

  if (op === '==') return same(actual, expected)
  if (op === '!=') return !same(actual, expected)
  if (op === 'contains') return contains(actual, expected)
  if (op === 'not_contains') return !contains(actual, expected)
  if (op === 'in') return Array.isArray(expected) && expected.some((item) => same(actual, item))
  if (op === 'not_in') return Array.isArray(expected) && !expected.some((item) => same(actual, item))

  const left = asNumber(actual)
  const right = asNumber(expected)
  if (left == null || right == null) return false
  if (op === '>') return left > right
  if (op === '>=') return left >= right
  if (op === '<') return left < right
  if (op === '<=') return left <= right
  return false
}

export function matchesCondition(condition: Condition, facts: Facts): boolean {
  if ('all' in condition) return condition.all.every((item) => matchesCondition(item, facts))
  if ('any' in condition) return condition.any.some((item) => matchesCondition(item, facts))
  return matchesPredicate(facts[condition.field], condition.op, condition.value)
}

/** 같은 주제는 더 강한 트리거 하나만 남긴다. 형식이 깨진 규칙은 건너뛴다. */
export function matchRules(rules: RuleInput[], facts: Facts): { matches: RuleMatch[]; skipped: number } {
  const best = new Map<string, RuleMatch>()
  let skipped = 0
  for (const rule of rules) {
    const parsed = ConditionSchema.safeParse(rule.condition)
    if (!parsed.success || !TRIGGER_RANK[rule.triggers]) {
      skipped += 1
      continue
    }
    if (!matchesCondition(parsed.data, facts)) continue
    const prev = best.get(rule.topic_id)
    if (!prev || TRIGGER_RANK[rule.triggers] > TRIGGER_RANK[prev.triggers]) {
      best.set(rule.topic_id, {
        rule_id: rule.id,
        topic_id: rule.topic_id,
        triggers: rule.triggers,
      })
    }
  }
  return { matches: Array.from(best.values()), skipped }
}

/** 판정에 쓰는 규칙. 관리자가 확인했고 켜져 있어야 한다. */
export function isConfirmedRule(rule: { active: boolean; reviewed_at: string | null }): boolean {
  return rule.active === true && rule.reviewed_at != null
}

export function describeCondition(condition: Condition): string {
  if ('all' in condition) {
    if (condition.all.length === 0) return '항상'
    return condition.all.map(describeCondition).join(' 그리고 ')
  }
  if ('any' in condition) {
    if (condition.any.length === 0) return '해당 없음'
    return condition.any.map(describeCondition).join(' 또는 ')
  }
  const field = FIELD_LABEL[condition.field] ?? condition.field
  if (condition.op === 'exists' || condition.op === 'not_exists') {
    return `${field} ${OP_LABEL[condition.op]}`
  }
  const value = Array.isArray(condition.value)
    ? condition.value.map(labelValue).join(', ')
    : labelValue(condition.value)
  return `${field} ${OP_LABEL[condition.op]} ${value}`.trim()
}
