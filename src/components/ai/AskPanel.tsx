'use client'

import { useRef, useState, useEffect } from 'react'
import Link from 'next/link'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {
  ArrowUp,
  Square,
  Paperclip,
  Scale,
  Library,
  FileText,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  History,
  BookOpen,
  Building2,
  Waves,
  GraduationCap,
  ClipboardCheck,
  SquarePen,
  ChevronDown,
} from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Spinner } from '@/components/ui/Spinner'
import { QuickUploadModal } from '@/components/documents/QuickUploadModal'
import { HistoryDrawer } from './HistoryDrawer'
import { daysLeft } from '@/lib/documents/limits'

type Rating = 'up' | 'down' | 'insufficient'

interface LawSource {
  kind: 'law'
  law_name: string
  article_no: string | null
  similarity: number
  source: string
  snippet: string
}

interface DocSource {
  kind: 'shared' | 'personal'
  document_id: string
  document_name: string
  similarity: number
  expires_at: string | null
  snippet: string
}

interface GuidelineSource {
  kind: 'guideline'
  section_id: string
  volume_id: number
  volume_name: string
  num: string
  title: string
  print_page: number | null
  snippet: string
}

interface FacilitySource {
  kind: 'facility'
  code: string
  name: string
  type_key: string
  region: string
  snippet: string
}

interface NoteSource {
  kind: 'note'
  book_id: string
  book_title: string
  anchor: string
  title: string
  snippet: string
}

interface Exam4Source {
  kind: 'exam4'
  id: string
  exam_year: number
  subject_name: string
  question_num: number
  snippet: string
}

type Source = LawSource | DocSource | GuidelineSource | FacilitySource | NoteSource | Exam4Source

/** 대화 한 턴: 질문 하나와 그 답변 */
interface Turn {
  id: string
  question: string
  answer: string
  sources: Source[]
  loading: boolean
  error: string | null
  qaLogId: string | null
  feedback: Rating | null
  /** 저장된 기록을 연 턴이면 그 기록의 시각 */
  viewingAt: string | null
}

/** 후속 질문에 함께 보내는 앞선 대화 수 (서버도 같은 수로 자른다) */
const HISTORY_TURNS = 4

const normalizeSources = (list: Source[] | undefined) =>
  (list ?? []).map((s) => ({ ...s, kind: s.kind ?? 'law' }) as Source)

let turnSeq = 0
const newTurnId = () => `t${Date.now().toString(36)}${(turnSeq++).toString(36)}`

interface Props {
  /** 준비 완료된 공용 자료 수 */
  sharedCount: number
  /** 준비 완료된 내 문서 수 (만료 전) */
  myCount: number
  /** 기록 화면에서 넘어온 경우: 저장된 답변을 바로 연다 */
  initialHistoryId?: string
  /** 오늘 남은 질문 횟수. 제한이 없는 계정(관리자)은 null */
  askRemaining: number | null
  askLimit: number
  /** 체크리스트 항목에서 넘어온 질문 */
  initialQuestion?: string
}

/**
 * 분야별 예시 질문. 실무요령·시설 예시는 운영 자료로 근거가 실제로 잡히는 것만 골랐다
 * (시설은 전국에 같은 이름이 하나뿐인 곳 — 이름이 겹치면 답이 여러 곳으로 갈린다).
 */
const EXAMPLE_GROUPS: Array<{ key: string; label: string; desc: string; icon: typeof Scale; questions: string[] }> = [
  {
    key: 'law',
    label: '법령·인허가',
    desc: '법제처 조문',
    icon: Scale,
    questions: ['지표조사 대상과 근거 조문은?', '전략환경영향평가 대상계획은?', '하천점용허가 신청 근거는?'],
  },
  {
    key: 'design',
    label: '설계 기준',
    desc: '조사설계실무요령',
    icon: BookOpen,
    questions: ['필댐 여유고 기준은?', '양수장 펌프 대수 결정 기준은?', '경지정리 표준구획 크기는?', '취입보 월류수심 기준은?'],
  },
  {
    key: 'hydro',
    label: '수문',
    desc: '실무요령 제5편',
    icon: Waves,
    questions: ['설계홍수량 산정 방법은?', '확률강우량 산정 절차는?'],
  },
  {
    key: 'facility',
    label: '시설 제원',
    desc: '농업기반시설 시설제원',
    icon: Building2,
    questions: ['병산 저수지 제원은?', '구하 방조제 길이와 높이는?'],
  },
  {
    key: 'exam4',
    label: '3급TEST',
    desc: '승진시험 사전공개문제',
    icon: ClipboardCheck,
    questions: ['공사 직원의 휴직 사유는?', '청렴의무와 금품 수수 금지 기준은?'],
  },
]

const MAX_QUESTION = 2000

export function AskPanel({
  sharedCount,
  myCount,
  initialQuestion = '',
  initialHistoryId,
  askRemaining,
  askLimit,
}: Props) {
  const [question, setQuestion] = useState(initialQuestion)
  /** 지금 대화의 턴들. 비어 있으면 첫 화면(예시 질문)을 보여 준다. */
  const [turns, setTurns] = useState<Turn[]>([])
  const [uploadOpen, setUploadOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(askRemaining)
  const [myDocs, setMyDocs] = useState(myCount)
  const abortRef = useRef<AbortController | null>(null)
  const turnRefs = useRef(new Map<string, HTMLDivElement>())
  const inputRef = useRef<HTMLTextAreaElement | null>(null)

  const loading = turns.some((t) => t.loading)
  const inChat = turns.length > 0

  const patchTurn = (id: string, patch: Partial<Turn> | ((t: Turn) => Partial<Turn>)) =>
    setTurns((prev) => prev.map((t) => (t.id === id ? { ...t, ...(typeof patch === 'function' ? patch(t) : patch) } : t)))

  const scrollToTurn = (id: string) =>
    requestAnimationFrame(() => turnRefs.current.get(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))

  /** 저장된 질문·답변·근거를 새 대화로 연다(새로 답변을 만들지 않는다). 이어서 질문할 수 있다. */
  async function viewHistory(id: string) {
    if (loading) return
    const turnId = newTurnId()
    const base: Turn = {
      id: turnId,
      question: '저장된 기록',
      answer: '',
      sources: [],
      loading: false,
      error: null,
      qaLogId: id,
      feedback: null,
      viewingAt: null,
    }
    try {
      const res = await fetch(`/api/ask/history/${id}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.item) throw new Error(body.error || '기록을 불러오지 못했습니다.')
      const item = body.item as { question: string; answer: string | null; sources: Source[]; created_at: string }
      setTurns([
        {
          ...base,
          question: item.question,
          answer: item.answer ?? '',
          sources: normalizeSources(item.sources),
          viewingAt: item.created_at,
        },
      ])
    } catch (e) {
      setTurns([{ ...base, qaLogId: null, error: (e as Error).message }])
    }
    setQuestion('')
    scrollToTurn(turnId)
  }

  useEffect(() => {
    if (initialHistoryId) viewHistory(initialHistoryId)
    // 처음 한 번만. viewHistory 는 상태 설정 함수만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHistoryId])

  async function sendFeedback(turn: Turn, rating: Rating) {
    if (!turn.qaLogId || turn.feedback) return
    patchTurn(turn.id, { feedback: rating })
    try {
      await fetch('/api/legal/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qaLogId: turn.qaLogId, rating }),
      })
    } catch {
      /* 피드백 실패는 조용히 무시 */
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  function newChat() {
    if (loading) stop()
    setTurns([])
    setQuestion('')
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      inputRef.current?.focus()
    })
  }

  /**
   * 질문을 보낸다. 앞선 턴(답변을 받은 것만)을 함께 보내 후속 질문으로 이어 답하게 한다.
   * replaceId 가 있으면 그 턴(실패·저장 기록)을 지우고 같은 자리에서 다시 묻는다.
   */
  async function ask(q: string, replaceId?: string) {
    const query = q.trim()
    if (!query || loading) return

    const before = replaceId ? turns.slice(0, Math.max(0, turns.findIndex((t) => t.id === replaceId))) : turns
    const history = before
      .filter((t) => t.answer && !t.error && !t.loading)
      .slice(-HISTORY_TURNS)
      .map((t) => ({ question: t.question, answer: t.answer }))

    const id = newTurnId()
    const turn: Turn = {
      id,
      question: query,
      answer: '',
      sources: [],
      loading: true,
      error: null,
      qaLogId: null,
      feedback: null,
      viewingAt: null,
    }
    setTurns([...before, turn])
    setQuestion('')
    scrollToTurn(id)

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch('/api/legal/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query, history }),
        signal: controller.signal,
      })

      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}))
        if (typeof j.remaining === 'number') setRemaining(j.remaining)
        throw new Error(j.error || `요청에 실패했습니다. (HTTP ${res.status})`)
      }

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          const t = line.trim()
          if (!t.startsWith('data:')) continue
          const payload = t.slice(5).trim()
          if (!payload) continue
          try {
            const ev = JSON.parse(payload)
            if (ev.type === 'sources') patchTurn(id, { sources: normalizeSources(ev.sources) })
            else if (ev.type === 'chunk') patchTurn(id, (cur) => ({ answer: cur.answer + ev.content }))
            else if (ev.type === 'done') {
              patchTurn(id, { qaLogId: ev.qaLogId ?? null })
              if (typeof ev.remaining === 'number') setRemaining(ev.remaining)
            } else if (ev.type === 'error') {
              patchTurn(id, { error: ev.message })
              if (typeof ev.remaining === 'number') setRemaining(ev.remaining)
            }
          } catch {
            /* 잘린 조각은 무시 */
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') patchTurn(id, { error: (e as Error).message })
    } finally {
      patchTurn(id, { loading: false })
      abortRef.current = null
    }
  }

  const composer = (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        ask(question)
      }}
      className="rounded-2xl border border-gray-300 bg-white shadow-card focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary/25 transition-shadow"
    >
      <label htmlFor="ask-input" className="sr-only">
        {inChat ? '이어서 질문' : '질문'}
      </label>
      <textarea
        id="ask-input"
        ref={inputRef}
        value={question}
        onChange={(e) => setQuestion(e.target.value.slice(0, MAX_QUESTION))}
        onKeyDown={(e) => {
          // Enter 로 전송, Shift+Enter 로 줄바꿈. 한글 조합 중 Enter 는 무시한다.
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault()
            ask(question)
          }
        }}
        rows={inChat ? 1 : 3}
        placeholder={
          inChat
            ? '이어서 질문하세요. 예) 그럼 준공년도는?'
            : '법령, 인허가 절차, 설계 기준, 시설 제원, 올린 문서에 대해 물어보세요. 예) 필댐 여유고 기준은?'
        }
        className={`block w-full resize-none bg-transparent px-4 sm:px-5 pb-2 text-base leading-relaxed text-gray-900 placeholder:text-gray-400 focus:outline-none ${inChat ? 'pt-3 max-h-40' : 'pt-4'}`}
      />
      <div className="flex items-center justify-between gap-3 px-3 sm:px-4 pb-3">
        <button
          type="button"
          onClick={() => setUploadOpen(true)}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-btn text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors"
        >
          <Paperclip size={16} aria-hidden="true" />
          <span className={inChat ? 'sr-only sm:not-sr-only' : ''}>내 문서 올리기</span>
        </button>
        <div className="flex items-center gap-2.5">
          {remaining !== null ? (
            <span
              className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold tabular-nums ${
                remaining === 0
                  ? 'bg-status-error-light text-status-error-ink'
                  : 'bg-surface-soft text-gray-700 border border-gray-200'
              }`}
              title={`오늘 AI 질문 사용 횟수 (${Math.max(0, askLimit - remaining)}/${askLimit})`}
              aria-live="polite"
            >
              오늘 {Math.max(0, askLimit - remaining)}/{askLimit}
            </span>
          ) : (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-surface-soft text-gray-600 border border-gray-200">
              관리자 · 무제한
            </span>
          )}
          {loading ? (
            <button
              type="button"
              onClick={stop}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-btn bg-gray-800 text-white text-sm font-medium hover:bg-gray-900 transition-colors"
            >
              <Square size={13} fill="currentColor" aria-hidden="true" />
              멈추기
            </button>
          ) : (
            <button
              type="submit"
              disabled={!question.trim() || remaining === 0}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-btn bg-primary-600 text-white text-sm font-semibold hover:bg-primary-700 disabled:bg-primary-disabled disabled:text-muted disabled:cursor-not-allowed transition-colors"
            >
              {inChat ? '보내기' : '질문하기'}
              <ArrowUp size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </form>
  )

  return (
    <div className="space-y-6">
      {/* ── 머리 ─────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between gap-3">
        <h2 id="ask-heading" className="text-2xl sm:text-[28px] font-bold text-gray-900 leading-tight">
          {inChat ? '농공AI 대화' : '무엇을 검토할까요?'}
        </h2>
        <div className="flex items-center gap-2 shrink-0">
          {inChat && (
            <button
              type="button"
              onClick={newChat}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors"
            >
              <SquarePen size={15} aria-hidden="true" />
              새 대화
            </button>
          )}
          {/* 내 질문 기록 — 누르면 왼쪽에서 패널이 나온다 */}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={historyOpen}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors"
          >
            <History size={15} aria-hidden="true" />
            {inChat ? '기록' : '질문 기록'}
          </button>
        </div>
      </div>

      {!inChat && (
        <section aria-labelledby="ask-heading" className="!mt-5">
          {composer}

          {/* 오늘 AI 질문 사용 횟수 (2/10 형식) */}
          {remaining !== null && (
            <p
              className={`mt-2.5 text-[13px] tabular-nums ${remaining === 0 ? 'font-medium text-status-error-ink' : 'text-gray-600'}`}
              aria-live="polite"
            >
              {remaining === 0
                ? `오늘 AI 질문(${askLimit}/${askLimit})을 모두 사용했습니다. 내일 0시(한국 시간)에 초기화됩니다.`
                : `오늘 AI 질문 사용 ${Math.max(0, askLimit - remaining)}/${askLimit}회 (남은 횟수 ${remaining}회 · 매일 0시 초기화)`}
            </p>
          )}

          {/* 검색 범위 */}
          <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm text-gray-600">
            <span>검색 범위</span>
            <Badge variant="primary">
              <Scale size={12} aria-hidden="true" /> 법령
            </Badge>
            <Link href="/guidelines" className="rounded-full">
              <Badge variant="info">
                <BookOpen size={12} aria-hidden="true" /> 실무요령·시설정보
              </Badge>
            </Link>
            <Link href="/notes" className="rounded-full">
              <Badge variant="success">
                <GraduationCap size={12} aria-hidden="true" /> 기술사노트
              </Badge>
            </Link>
            <Link href="/exam" className="rounded-full">
              <Badge variant="amber">
                <ClipboardCheck size={12} aria-hidden="true" /> 3급TEST
              </Badge>
            </Link>
            <Link href="/documents?tab=shared" className="rounded-full">
              <Badge variant="teal">
                <Library size={12} aria-hidden="true" /> 공용 자료 {sharedCount}건
              </Badge>
            </Link>
            <Link href="/documents?tab=mine" className="rounded-full">
              <Badge variant="amber">
                <FileText size={12} aria-hidden="true" /> 내 문서 {myDocs}건
              </Badge>
            </Link>
          </p>

          <div className="mt-6">
            <p className="text-sm font-medium text-gray-700 mb-3">이렇게 물어보세요</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {EXAMPLE_GROUPS.map(({ key, label, desc, icon: Icon, questions }) => (
                <div key={key} className="rounded-card border border-gray-200 bg-white px-4 py-3">
                  <p className="flex items-baseline gap-2">
                    <Icon size={15} className="self-center text-gray-500 shrink-0" aria-hidden="true" />
                    <span className="text-sm font-semibold text-gray-900">{label}</span>
                    <span className="text-xs text-gray-600">{desc}</span>
                  </p>
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {questions.map((ex) => (
                      <li key={ex}>
                        <button
                          type="button"
                          onClick={() => ask(ex)}
                          className="text-left text-sm px-3 py-1.5 rounded-full border border-gray-300 bg-white text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors"
                        >
                          {ex}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── 대화 ─────────────────────────────────────────────────── */}
      {inChat && (
        <section aria-label="대화" className="space-y-6">
          {turns.map((turn, i) => (
            <TurnView
              key={turn.id}
              turn={turn}
              isLast={i === turns.length - 1}
              refCallback={(el) => {
                if (el) turnRefs.current.set(turn.id, el)
                else turnRefs.current.delete(turn.id)
              }}
              onRetry={() => ask(turn.question, turn.id)}
              onFeedback={(r) => sendFeedback(turn, r)}
            />
          ))}

          {/* 입력창 — 대화 아래에 붙어 있고 스크롤해도 화면 아래에 남는다 */}
          <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-[max(1rem,env(safe-area-inset-bottom))] z-20 -mx-1 px-1 pt-3 pb-1 bg-gradient-to-t from-surface-soft via-surface-soft/95 to-transparent">
            {composer}
            {remaining === 0 && (
              <p className="mt-1.5 px-1 text-[13px] font-medium text-status-error-ink">
                오늘 AI 질문({askLimit}/{askLimit})을 모두 사용했습니다. 내일 0시(한국 시간)에 초기화됩니다.
              </p>
            )}
          </div>
        </section>
      )}

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={viewHistory}
        activeId={turns.length === 1 && turns[0].viewingAt ? turns[0].qaLogId : null}
      />

      <QuickUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setMyDocs((n) => n + 1)}
      />
    </div>
  )
}

/** 대화 한 턴: 오른쪽 질문 말풍선 + 답변 카드(피드백·근거) */
function TurnView({
  turn,
  isLast,
  refCallback,
  onRetry,
  onFeedback,
}: {
  turn: Turn
  isLast: boolean
  refCallback: (el: HTMLDivElement | null) => void
  onRetry: () => void
  onFeedback: (r: Rating) => void
}) {
  const { question, answer, sources, loading, error, qaLogId, feedback, viewingAt } = turn
  return (
    <div ref={refCallback} className="scroll-mt-4 space-y-3">
      <div className="flex justify-end">
        <p className="max-w-[85%] rounded-2xl rounded-br-md bg-primary-600 px-4 py-2.5 text-[15px] font-medium leading-relaxed text-white whitespace-pre-wrap break-words">
          {question}
        </p>
      </div>

      <section aria-label="답변" className="rounded-card border border-gray-200 bg-white">
        <div className="px-5 sm:px-7 py-5" aria-live={isLast ? 'polite' : undefined} aria-busy={loading}>
          {viewingAt && !loading && (
            <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 rounded-btn bg-gray-100 text-[13px] text-gray-700">
              <span>
                {new Date(viewingAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                에 받은 답변입니다. 아래에서 이어서 질문할 수 있습니다.
              </span>
              <button type="button" onClick={onRetry} className="font-semibold text-primary-700 hover:underline">
                지금 다시 질문하기
              </button>
            </p>
          )}
          {error ? (
            <div role="alert" className="flex items-start gap-2 text-status-error-ink">
              <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              <div>
                <p className="font-semibold">답변을 만들지 못했습니다.</p>
                <p className="text-sm mt-0.5">{error}</p>
                <button type="button" onClick={onRetry} className="mt-2 text-sm font-semibold underline underline-offset-2">
                  다시 시도
                </button>
              </div>
            </div>
          ) : answer ? (
            <div className="prose-chat">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{answer}</ReactMarkdown>
            </div>
          ) : loading ? (
            <p className="flex items-center gap-2 text-gray-600">
              <Spinner size="sm" /> 근거를 찾고 답변을 쓰는 중입니다…
            </p>
          ) : (
            <p className="text-gray-600">답변이 중단되었습니다.</p>
          )}

          {/* 피드백 */}
          {answer && !loading && qaLogId && (
            <div className="mt-5 pt-4 border-t border-gray-200 flex flex-wrap items-center gap-2">
              {feedback ? (
                <span className="text-sm text-gray-700">의견 감사합니다.</span>
              ) : (
                <>
                  <span className="text-sm text-gray-700 mr-1">답변이 도움이 됐나요?</span>
                  <FeedbackButton onClick={() => onFeedback('up')} icon={<ThumbsUp size={14} />}>
                    도움됨
                  </FeedbackButton>
                  <FeedbackButton onClick={() => onFeedback('down')} icon={<ThumbsDown size={14} />}>
                    부정확
                  </FeedbackButton>
                  <FeedbackButton onClick={() => onFeedback('insufficient')} icon={<AlertCircle size={14} />}>
                    근거 부족
                  </FeedbackButton>
                </>
              )}
            </div>
          )}
        </div>

        {/* 답변이 끝나면 서버가 실제로 인용한 근거만 다시 보낸다 — 그 전에는 감춘다 */}
        {!loading && sources.length > 0 && <SourcesBlock sources={sources} open={isLast} />}
      </section>
    </div>
  )
}

/** 답변에 쓴 근거. 마지막 답변은 펼쳐 두고, 앞선 답변은 접어 둔다. */
function SourcesBlock({ sources, open }: { sources: Source[]; open: boolean }) {
  const lawSources = sources.filter((s): s is LawSource => s.kind === 'law')
  const sharedSources = sources.filter((s): s is DocSource => s.kind === 'shared')
  const personalSources = sources.filter((s): s is DocSource => s.kind === 'personal')
  const guideSources = sources.filter((s): s is GuidelineSource => s.kind === 'guideline')
  const facilitySources = sources.filter((s): s is FacilitySource => s.kind === 'facility')
  const noteSources = sources.filter((s): s is NoteSource => s.kind === 'note')
  const exam4Sources = sources.filter((s): s is Exam4Source => s.kind === 'exam4')
  return (
    <details open={open} className="group/src border-t border-gray-200">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-5 sm:px-7 py-3.5 text-sm font-bold text-gray-900 [&::-webkit-details-marker]:hidden">
        답변에 쓴 근거 {sources.length}건
        <ChevronDown size={16} className="text-gray-500 transition-transform group-open/src:rotate-180" aria-hidden="true" />
      </summary>
      <div className="px-5 sm:px-7 pb-5 space-y-4">
        <SourceGroup title="법령" count={lawSources.length}>
          {lawSources.map((s, i) => (
            <SourceItem
              key={`law-${i}`}
              badge={<Badge variant="primary">법령</Badge>}
              title={`「${s.law_name}」 ${s.article_no ?? ''}`.trim()}
              meta={s.source === 'source_only' ? '전문 미확인' : undefined}
              snippet={s.snippet}
            />
          ))}
        </SourceGroup>
        <SourceGroup title="실무요령" count={guideSources.length}>
          {guideSources.map((s, i) => (
            <SourceItem
              key={`guide-${i}`}
              href={`/guidelines/s/${encodeURIComponent(s.section_id)}`}
              badge={<Badge variant="info">실무요령</Badge>}
              title={`제${s.volume_id}편 ${s.volume_name} ${s.num} ${s.title}`}
              meta={s.print_page ? `원문 p.${s.print_page}` : undefined}
              snippet={s.snippet}
            />
          ))}
        </SourceGroup>
        <SourceGroup title="시설" count={facilitySources.length}>
          {facilitySources.map((s, i) => (
            <SourceItem
              key={`fac-${i}`}
              href={`/guidelines/facilities/${encodeURIComponent(s.code)}`}
              badge={
                <Badge variant="info">
                  <Building2 size={11} aria-hidden="true" /> 시설
                </Badge>
              }
              title={`${s.name} ${s.type_key} · ${s.region}`}
              snippet={s.snippet}
            />
          ))}
        </SourceGroup>
        <SourceGroup title="기술사노트" count={noteSources.length}>
          {noteSources.map((s, i) => (
            <SourceItem
              key={`note-${i}`}
              href={`/notes/${s.book_id}/${encodeURIComponent(s.anchor)}`}
              badge={<Badge variant="success">기술사노트</Badge>}
              title={`${s.book_title} · ${s.title}`}
              snippet={s.snippet}
            />
          ))}
        </SourceGroup>
        <SourceGroup title="3급TEST" count={exam4Sources.length}>
          {exam4Sources.map((s, i) => (
            <SourceItem
              key={`exam4-${i}`}
              href="/exam"
              badge={<Badge variant="amber">3급TEST</Badge>}
              title={`${s.exam_year} ${s.subject_name} ${s.question_num}번`}
              snippet={s.snippet}
            />
          ))}
        </SourceGroup>
        <SourceGroup title="공용 자료" count={sharedSources.length}>
          {sharedSources.map((s, i) => (
            <SourceItem key={`shared-${i}`} badge={<Badge variant="teal">공용</Badge>} title={s.document_name} snippet={s.snippet} />
          ))}
        </SourceGroup>
        <SourceGroup title="내 문서" count={personalSources.length}>
          {personalSources.map((s, i) => {
            const d = daysLeft(s.expires_at)
            return (
              <SourceItem
                key={`mine-${i}`}
                badge={<Badge variant="amber">내 문서</Badge>}
                title={s.document_name}
                meta={d != null ? `보관 D-${Math.max(d, 0)}` : undefined}
                snippet={s.snippet}
              />
            )
          })}
        </SourceGroup>
      </div>
    </details>
  )
}

function FeedbackButton({
  onClick,
  icon,
  children,
}: {
  onClick: () => void
  icon: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-full border border-gray-300 text-gray-800 hover:bg-gray-100 transition-colors"
    >
      {icon}
      {children}
    </button>
  )
}

function SourceGroup({
  title,
  count,
  children,
}: {
  title: string
  count: number
  children: React.ReactNode
}) {
  if (count === 0) return null
  return (
    <div>
      <p className="text-xs font-semibold text-gray-600 mb-1.5">
        {title} {count}건
      </p>
      <ul className="grid gap-2 sm:grid-cols-2">{children}</ul>
    </div>
  )
}

function SourceItem({
  badge,
  title,
  meta,
  snippet,
  href,
}: {
  badge: React.ReactNode
  title: string
  meta?: string
  snippet: string
  /** 있으면 근거 원문으로 가는 링크 */
  href?: string
}) {
  const body = (
    <>
      <div className="flex items-start gap-2">
        <span className="shrink-0 mt-px">{badge}</span>
        <p className={`text-sm font-semibold break-words min-w-0 ${href ? 'text-primary-700 underline-offset-2 group-hover:underline' : 'text-gray-900'}`}>
          {title}
        </p>
      </div>
      <p className="mt-1.5 text-[13px] leading-relaxed text-gray-600 line-clamp-2">{snippet}</p>
      {meta && <p className="mt-1 text-xs font-medium text-gray-600">{meta}</p>}
    </>
  )
  return (
    <li className="rounded-lg border border-gray-200 bg-gray-100/50">
      {href ? (
        <Link href={href} className="group block p-3 rounded-lg hover:border-primary-600 hover:bg-white transition-colors">
          {body}
        </Link>
      ) : (
        <div className="p-3">{body}</div>
      )}
    </li>
  )
}
