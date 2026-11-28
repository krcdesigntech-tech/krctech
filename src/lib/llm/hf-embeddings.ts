/**
 * HuggingFace 임베딩 (BAAI/bge-m3, 1024차원) — 서버 전용.
 *
 * 옵션 C: Gemini 무료 할당량 이슈로 임베딩을 HuggingFace로 전환.
 * HuggingFace Inference Providers 크레딧이 없으면 같은 모델(OpenRouter `baai/bge-m3`)로 이어간다.
 * 생성(답변)은 OpenRouter 또는 Claude (`@/lib/llm/openrouter`).
 *
 * - `embedQuery`/`embedText`     : 단건 (질의)
 * - `embedDocuments`/`embedTexts`: 배치 (적재)
 *
 * 적재(스크립트)와 질의(API)가 동일 모델/차원을 써야 검색이 동작한다.
 * 모델/차원 변경은 DB 전체 재임베딩이 필요한 breaking change.
 */

import { HfInference } from '@huggingface/inference'
import type { InferenceProviderOrPolicy } from '@huggingface/inference'
import { OPENROUTER_BASE } from './openrouter-models'

const EMBEDDING_MODEL = 'BAAI/bge-m3'
export const EMBEDDING_DIM = 1024
const BATCH_SIZE = 8
// HF 무료 서버리스(hf-inference)는 콜드스타트/혼잡 시 50~70초까지 튀어 12초로는 자주 실패한다.
// 기본 30초 + provider 'auto'(HF가 가용 provider로 라우팅) + 질의 재시도로 안정화.
const DEFAULT_TIMEOUT_MS = 30_000
const QUERY_ATTEMPTS = 3
const BATCH_ATTEMPTS = 6

const hf = () => new HfInference(process.env.HF_TOKEN)
const provider = (): InferenceProviderOrPolicy =>
  (process.env.HF_EMBEDDING_PROVIDER || 'auto') as InferenceProviderOrPolicy
const OPENROUTER_EMBED_MODEL = 'baai/bge-m3'

/** 크레딧 오류가 난 프로세스는 HuggingFace를 다시 치지 않는다. */
let hfCreditsExhausted = false

/** Inference Providers 무료 크레딧이 없을 때 라우터가 돌려주는 오류. */
export function isHfCreditsError(err: unknown): boolean {
  const e = err as { status?: number; httpStatus?: number; message?: string }
  const status = e?.status ?? e?.httpStatus
  return status === 402 || /pre-paid credits|subscribe to PRO|insufficient credits/i.test(e?.message ?? '')
}

/** 저장 전 차원 검증. */
export function assertEmbeddingDim(embedding: number[], dim = EMBEDDING_DIM): number[] {
  if (!Array.isArray(embedding) || embedding.length !== dim) {
    throw new Error(`임베딩 차원 불일치: expected ${dim}, got ${embedding?.length}`)
  }
  return embedding
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

function timeoutMs(): number {
  const raw = Number(process.env.HF_EMBED_TIMEOUT_MS)
  return Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_TIMEOUT_MS
}

async function withTimeout<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const ms = timeoutMs()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await operation(controller.signal)
  } catch (err) {
    const e = err as { name?: string; message?: string }
    if (e?.name === 'AbortError') {
      throw new Error(`HF 임베딩 요청 타임아웃(${ms}ms)`)
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

function isRetryable(err: unknown): boolean {
  const e = err as { status?: number; name?: string; message?: string }
  return (
    e?.status === 429 ||
    (e?.status ?? 0) >= 500 ||
    e?.name === 'AbortError' ||
    /rate|loading|timeout|timed out|abort/i.test(e?.message ?? '')
  )
}

async function embedOpenRouter(texts: string[]): Promise<number[][]> {
  const key = process.env.OPENROUTER_API_KEY
  if (!key) {
    throw new Error(
      'HuggingFace 임베딩 크레딧이 없습니다. 같은 bge-m3로 이어가려면 OPENROUTER_API_KEY가 필요합니다.'
    )
  }
  const res = await fetch(`${OPENROUTER_BASE}/embeddings`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000',
      'X-Title': 'KRCTech Legal QA',
    },
    body: JSON.stringify({
      model: OPENROUTER_EMBED_MODEL,
      input: texts.length === 1 ? texts[0] : texts,
      encoding_format: 'float',
    }),
  })
  if (!res.ok) {
    const body = await res.text()
    throw new Error(`OpenRouter 임베딩 실패 (${res.status}): ${body.slice(0, 300)}`)
  }
  const json = (await res.json()) as {
    data?: Array<{ index?: number; embedding?: number[] }>
  }
  const rows = [...(json.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
  if (rows.length !== texts.length) {
    throw new Error(`OpenRouter 임베딩 개수 불일치: expected ${texts.length}, got ${rows.length}`)
  }
  return rows.map((row) => assertEmbeddingDim(row.embedding ?? []))
}

function openRouterKey(): string | undefined {
  const key = process.env.OPENROUTER_API_KEY?.trim()
  return key || undefined
}

async function featureExtraction(text: string): Promise<number[]> {
  // 운영 키는 OpenRouter에 있다. HuggingFace는 크레딧이 없어 질문마다 실패한다.
  if (openRouterKey() || hfCreditsExhausted) return (await embedOpenRouter([text]))[0]
  try {
    const result = await withTimeout((signal) =>
      hf().featureExtraction(
        { model: EMBEDDING_MODEL, inputs: text, provider: provider() },
        { signal }
      )
    )
    return assertEmbeddingDim(Array.from(result as number[]))
  } catch (err) {
    if (!isHfCreditsError(err)) throw err
    hfCreditsExhausted = true
    return (await embedOpenRouter([text]))[0]
  }
}

export async function embedQuery(text: string): Promise<number[]> {
  for (let attempt = 0; attempt < QUERY_ATTEMPTS; attempt++) {
    try {
      return await featureExtraction(text)
    } catch (err) {
      if (!isRetryable(err) || attempt === QUERY_ATTEMPTS - 1) throw err
      await sleep(Math.min(1000 * 2 ** attempt, 5000))
    }
  }
  throw new Error('HF 임베딩 요청 실패')
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  if (openRouterKey() || hfCreditsExhausted) {
    const out: number[][] = []
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = await embedOpenRouter(texts.slice(i, i + BATCH_SIZE))
      for (const row of batch) out.push(row)
    }
    return out
  }
  const out: number[][] = []
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE)
    let attempt = 0
    while (true) {
      try {
        const results = await Promise.all(batch.map((t) => featureExtraction(t)))
        out.push(...results)
        break
      } catch (err) {
        // 429/5xx/timeout 지수 백오프 (HF 무료 추론 throttle 대응)
        if (isRetryable(err) && attempt < BATCH_ATTEMPTS) {
          await sleep(Math.min(2000 * 2 ** attempt, 30000))
          attempt++
          continue
        }
        throw err
      }
    }
  }
  return out
}

// ── 기존 호출부 호환 alias ───────────────────────────────────────────────
export const embedText = embedQuery
export const embedTexts = embedDocuments
