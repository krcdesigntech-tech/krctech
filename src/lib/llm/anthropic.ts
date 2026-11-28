/**
 * 답변 생성 — Claude(Anthropic) 엔진 (서버 전용).
 *
 * 질문 엔진은 `LLM_PROVIDER=claude` 일 때만 이 모듈을 탄다. 변수를 지우거나
 * 다른 값으로 두면 기존 Groq → OpenRouter 체인(`./openrouter`)으로 돌아간다.
 * 보고서에서 사업 칸을 채우는 경로는 그 설정과 상관없이 이 모듈을 호출한다.
 *
 * 환경 변수
 *   LLM_PROVIDER=claude          엔진 스위치
 *   ANTHROPIC_API_KEY            API 키 (없으면 CLAUDE321 → CLAUDE123 순으로 사용)
 *   CLAUDE_EFFORT                low | medium | high | xhigh | max (기본 medium)
 *
 * 모델은 claude-sonnet-5-5 로 고정한다. 환경 변수로 바꾸지 않는다.
 */

import Anthropic from '@anthropic-ai/sdk'
import type { LlmMessage } from './openrouter'

/** 모든 Claude 호출이 쓰는 모델. */
export const CLAUDE_MODEL = 'claude-sonnet-5-5'

export function claudeModelName(): string {
  return CLAUDE_MODEL
}

type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export function isClaudeEnabled(): boolean {
  return (process.env.LLM_PROVIDER ?? '').trim().toLowerCase() === 'claude'
}

function apiKey(): string {
  const k = process.env.ANTHROPIC_API_KEY || process.env.CLAUDE321 || process.env.CLAUDE123
  if (!k) throw new Error('Claude API 키가 없습니다 (ANTHROPIC_API_KEY / CLAUDE321).')
  return k
}

let client: Anthropic | null = null
function getClient(): Anthropic {
  if (!client) client = new Anthropic({ apiKey: apiKey() })
  return client
}

function effort(fallback: Effort): Effort {
  const e = process.env.CLAUDE_EFFORT?.trim() as Effort | undefined
  return e && ['low', 'medium', 'high', 'xhigh', 'max'].includes(e) ? e : fallback
}

/**
 * OpenAI 형식 메시지 → Claude 형식.
 * system 메시지는 위치와 상관없이 모아 top-level system 으로 보낸다.
 */
function toClaude(messages: LlmMessage[]): {
  system: string | undefined
  messages: Anthropic.Beta.BetaMessageParam[]
} {
  const system = messages
    .filter((m) => m.role === 'system')
    .map((m) => m.content)
    .join('\n\n')
  const rest: Anthropic.Beta.BetaMessageParam[] = messages
    .filter((m): m is LlmMessage & { role: 'user' | 'assistant' } => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }))
  // 첫 메시지는 user 여야 한다.
  while (rest.length && rest[0].role !== 'user') rest.shift()
  if (!rest.length) rest.push({ role: 'user', content: '위 지시에 따라 답하라.' })
  return { system: system || undefined, messages: rest }
}

/**
 * 공통 요청 파라미터.
 * - thinking 은 Sonnet 5.5 에서 기본 adaptive 이고, 깊이는 effort 로 조절한다.
 * - thinking 토큰도 max_tokens 에 포함되므로 호출부 값(기본 1024)보다 넉넉히 잡는다.
 * - 안전 분류기 거절 시 서버 측 fallback 모델로 자동 재시도(fallbacks: "default").
 */
function params(messages: LlmMessage[], maxTokens: number, defaultEffort: Effort) {
  const { system, messages: msgs } = toClaude(messages)
  return {
    model: claudeModelName(),
    max_tokens: Math.max(maxTokens, 16000),
    ...(system ? { system } : {}),
    messages: msgs,
    output_config: { effort: effort(defaultEffort) },
    betas: ['server-side-fallback-2026-07-01'] as Anthropic.Beta.AnthropicBeta[],
    fallbacks: 'default' as const,
  }
}

/** 스트리밍 생성: 텍스트 델타만 내보낸다. */
export async function* claudeStream(
  messages: LlmMessage[],
  maxTokens = 1024
): AsyncGenerator<string> {
  const stream = getClient().beta.messages.stream(params(messages, maxTokens, 'medium'))
  let yielded = false
  for await (const event of stream) {
    if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
      yielded = true
      yield event.delta.text
    }
  }
  const final = await stream.finalMessage()
  if (final.stop_reason === 'refusal' && !yielded) {
    throw new Error('Claude가 이 요청에 대한 답변을 거절했습니다.')
  }
  if (!yielded) throw new Error(`Claude 응답이 비어 있습니다 (stop_reason=${final.stop_reason}).`)
}

/** 비스트리밍 생성(판정·JSON 용). 기본 effort 는 low. */
export async function claudeText(messages: LlmMessage[], maxTokens = 1024): Promise<string> {
  const stream = getClient().beta.messages.stream(params(messages, maxTokens, 'low'))
  const final = await stream.finalMessage()
  if (final.stop_reason === 'refusal') throw new Error('Claude가 이 요청에 대한 답변을 거절했습니다.')
  const text = final.content
    .map((b) => (b.type === 'text' ? b.text : ''))
    .join('')
    .trim()
  if (!text) throw new Error(`Claude 응답이 비어 있습니다 (stop_reason=${final.stop_reason}).`)
  return text
}
