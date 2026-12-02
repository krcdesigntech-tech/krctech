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

type Source = LawSource | DocSource | GuidelineSource | FacilitySource | NoteSource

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
  const [asked, setAsked] = useState('')
  const [answer, setAnswer] = useState('')
  const [sources, setSources] = useState<Source[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qaLogId, setQaLogId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Rating | null>(null)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [remaining, setRemaining] = useState<number | null>(askRemaining)
  const [myDocs, setMyDocs] = useState(myCount)
  /** 저장된 기록을 보고 있을 때 그 기록의 시각. 새로 질문하면 null. */
  const [viewingAt, setViewingAt] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const answerRef = useRef<HTMLDivElement | null>(null)

  /** 저장된 질문·답변·근거를 다시 연다(새로 답변을 만들지 않는다). */
  async function viewHistory(id: string) {
    if (loading) return
    setError(null)
    try {
      const res = await fetch(`/api/ask/history/${id}`)
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.item) throw new Error(body.error || '기록을 불러오지 못했습니다.')
      const item = body.item as { question: string; answer: string | null; sources: Source[]; created_at: string }
      setQuestion(item.question)
      setAsked(item.question)
      setAnswer(item.answer ?? '')
      setSources((item.sources ?? []).map((s) => ({ ...s, kind: s.kind ?? 'law' }) as Source))
      setQaLogId(id)
      setFeedback(null)
      setViewingAt(item.created_at)
    } catch (e) {
      setAsked((prev) => prev || '저장된 기록')
      setAnswer('')
      setSources([])
      setViewingAt(null)
      setError((e as Error).message)
    }
    requestAnimationFrame(() => answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  useEffect(() => {
    if (initialHistoryId) viewHistory(initialHistoryId)
    // 처음 한 번만. viewHistory 는 상태 설정 함수만 쓴다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialHistoryId])

  async function sendFeedback(rating: Rating) {
    if (!qaLogId || feedback) return
    setFeedback(rating)
    try {
      await fetch('/api/legal/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qaLogId, rating }),
      })
    } catch {
      /* 피드백 실패는 조용히 무시 */
    }
  }

  function stop() {
    abortRef.current?.abort()
  }

  async function ask(q: string) {
    const query = q.trim()
    if (!query || loading) return

    setLoading(true)
    setViewingAt(null)
    setError(null)
    setAsked(query)
    setAnswer('')
    setSources([])
    setQaLogId(null)
    setFeedback(null)
    // 답변 영역이 보이도록 살짝 내려준다.
    requestAnimationFrame(() =>
      answerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    )

    const controller = new AbortController()
    abortRef.current = controller

    try {
      const res = await fetch('/api/legal/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: query }),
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
            if (ev.type === 'sources') {
              // 예전 형식(kind 없음)은 법령 근거로 본다.
              setSources(
                ((ev.sources || []) as Source[]).map((s) => ({ ...s, kind: s.kind ?? 'law' }) as Source)
              )
            } else if (ev.type === 'chunk') setAnswer((prev) => prev + ev.content)
            else if (ev.type === 'done') {
              setQaLogId(ev.qaLogId ?? null)
              if (typeof ev.remaining === 'number') setRemaining(ev.remaining)
            } else if (ev.type === 'error') {
              setError(ev.message)
              if (typeof ev.remaining === 'number') setRemaining(ev.remaining)
            }
          } catch {
            /* 잘린 조각은 무시 */
          }
        }
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') {
        setError((e as Error).message)
      }
    } finally {
      setLoading(false)
      abortRef.current = null
    }
  }

  const lawSources = sources.filter((s): s is LawSource => s.kind === 'law')
  const sharedSources = sources.filter((s): s is DocSource => s.kind === 'shared')
  const personalSources = sources.filter((s): s is DocSource => s.kind === 'personal')
  const guideSources = sources.filter((s): s is GuidelineSource => s.kind === 'guideline')
  const facilitySources = sources.filter((s): s is FacilitySource => s.kind === 'facility')
  const noteSources = sources.filter((s): s is NoteSource => s.kind === 'note')
  const showResult = !!asked

  return (
    <div className="space-y-8">
      {/* ── 질문 입력 ─────────────────────────────────────────────── */}
      <section aria-labelledby="ask-heading">
        <div className="flex items-center justify-between gap-3">
          <h2 id="ask-heading" className="text-2xl sm:text-[28px] font-bold text-gray-900 leading-tight">
            무엇을 검토할까요?
          </h2>
          {/* 내 질문 기록 — 누르면 왼쪽에서 패널이 나온다 */}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={historyOpen}
            className="shrink-0 inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-gray-300 bg-white text-sm font-medium text-gray-800 hover:border-primary-600 hover:text-primary-700 transition-colors"
          >
            <History size={15} aria-hidden="true" />
            질문 기록
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault()
            ask(question)
          }}
          className="mt-5 rounded-2xl border border-gray-300 bg-white shadow-card focus-within:border-primary-600 focus-within:ring-2 focus-within:ring-primary/25 transition-shadow"
        >
          <label htmlFor="ask-input" className="sr-only">
            질문
          </label>
          <textarea
            id="ask-input"
            value={question}
            onChange={(e) => setQuestion(e.target.value.slice(0, MAX_QUESTION))}
            onKeyDown={(e) => {
              // Enter 로 전송, Shift+Enter 로 줄바꿈. 한글 조합 중 Enter 는 무시한다.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                ask(question)
              }
            }}
            rows={3}
            placeholder="법령, 인허가 절차, 설계 기준, 시설 제원, 올린 문서에 대해 물어보세요. 예) 필댐 여유고 기준은?"
            className="block w-full resize-none bg-transparent px-4 sm:px-5 pt-4 pb-2 text-base leading-relaxed text-gray-900 placeholder:text-gray-400 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-3 px-3 sm:px-4 pb-3">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-btn text-sm font-medium text-gray-700 hover:bg-gray-100 transition-colors"
            >
              <Paperclip size={16} aria-hidden="true" />
              내 문서 올리기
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
                  질문하기
                  <ArrowUp size={16} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        </form>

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

        {!showResult && (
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
                          onClick={() => {
                            setQuestion(ex)
                            ask(ex)
                          }}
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
        )}
      </section>

      {/* ── 답변 ─────────────────────────────────────────────────── */}
      <div ref={answerRef} className="scroll-mt-4">
        {showResult && (
          <section aria-label="답변" className="rounded-card border border-gray-200 bg-white">
            <div className="px-5 sm:px-7 py-4 border-b border-gray-200 bg-gray-100/60 rounded-t-card">
              <p className="text-xs font-semibold text-gray-600">질문</p>
              <p className="mt-0.5 text-base font-semibold text-gray-900 whitespace-pre-wrap break-words">
                {asked}
              </p>
            </div>

            <div className="px-5 sm:px-7 py-6" aria-live="polite" aria-busy={loading}>
              {viewingAt && !loading && (
                <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 rounded-btn bg-gray-100 text-[13px] text-gray-700">
                  <span>
                    {new Date(viewingAt).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}
                    에 받은 답변입니다.
                  </span>
                  <button type="button" onClick={() => ask(asked)} className="font-semibold text-primary-700 hover:underline">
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
                    <button
                      type="button"
                      onClick={() => ask(asked)}
                      className="mt-2 text-sm font-semibold underline underline-offset-2"
                    >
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
                <div className="mt-6 pt-4 border-t border-gray-200 flex flex-wrap items-center gap-2">
                  {feedback ? (
                    <span className="text-sm text-gray-700">의견 감사합니다.</span>
                  ) : (
                    <>
                      <span className="text-sm text-gray-700 mr-1">답변이 도움이 됐나요?</span>
                      <FeedbackButton onClick={() => sendFeedback('up')} icon={<ThumbsUp size={14} />}>
                        도움됨
                      </FeedbackButton>
                      <FeedbackButton onClick={() => sendFeedback('down')} icon={<ThumbsDown size={14} />}>
                        부정확
                      </FeedbackButton>
                      <FeedbackButton
                        onClick={() => sendFeedback('insufficient')}
                        icon={<AlertCircle size={14} />}
                      >
                        근거 부족
                      </FeedbackButton>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* 근거 */}
            {sources.length > 0 && (
              <div className="px-5 sm:px-7 py-5 border-t border-gray-200">
                <h3 className="text-sm font-bold text-gray-900">답변에 쓴 근거 {sources.length}건</h3>
                <div className="mt-3 space-y-4">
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
                  <SourceGroup title="공용 자료" count={sharedSources.length}>
                    {sharedSources.map((s, i) => (
                      <SourceItem
                        key={`shared-${i}`}
                        badge={<Badge variant="teal">공용</Badge>}
                        title={s.document_name}
                        snippet={s.snippet}
                      />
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
              </div>
            )}
          </section>
        )}
      </div>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onSelect={viewHistory}
        activeId={viewingAt ? qaLogId : null}
      />

      <QuickUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => setMyDocs((n) => n + 1)}
      />
    </div>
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
