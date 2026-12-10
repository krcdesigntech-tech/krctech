'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Grid2x2,
  RotateCcw,
  Save,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react'
import { clsx } from 'clsx'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { parseExplanation } from '@/lib/exam4/scheduler'
import {
  CHOICE_LABELS,
  CONFIDENCE_META,
  LEITNER_BOX_LABELS,
  WRONG_REASON_META,
  type ChoiceKey,
  type ConfidenceLevel,
  type Exam4Progress,
  type Exam4Question,
  type Exam4Session,
  type ExamYear,
  type StudyMode,
  type WrongReason,
} from '@/lib/exam4/types'

const CHOICE_KEYS: ChoiceKey[] = ['a', 'b', 'c', 'd']

interface AttemptRecord {
  choice: ChoiceKey
  confidence: ConfidenceLevel
  isCorrect: boolean
  intervalDays?: number
  box?: number
}

interface Props {
  title: string
  subtitle?: string
  mode: StudyMode
  year: ExamYear
  subjectId: string | null
  questions: Exam4Question[]
  progressMap: Map<string, Exam4Progress>
  mockDurationSec?: number
  onProgressUpdated: (progress: Exam4Progress) => void
  onSessionSaved: (session: Exam4Session) => void
  onRetryWrong: (wrongQuestions: Exam4Question[]) => void
  onExit: () => void
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const mm = String(Math.floor(s / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return `${mm}:${ss}`
}

export function Exam4QuizRunner({
  title,
  subtitle,
  mode,
  year,
  subjectId,
  questions,
  progressMap,
  mockDurationSec = 40 * 60,
  onProgressUpdated,
  onSessionSaved,
  onRetryWrong,
  onExit,
}: Props) {
  const isMock = mode === 'mock'
  const [index, setIndex] = useState(0)
  const [selectedChoice, setSelectedChoice] = useState<ChoiceKey | null>(null)
  const [confidence, setConfidence] = useState<ConfidenceLevel>('sure')
  const [eliminated, setEliminated] = useState<Record<string, Set<ChoiceKey>>>({})
  const [attempts, setAttempts] = useState<Record<string, AttemptRecord>>({})
  const [mockChoices, setMockChoices] = useState<Record<string, { choice: ChoiceKey; confidence: ConfidenceLevel }>>({})
  const [mockSubmitted, setMockSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [showNavGrid, setShowNavGrid] = useState(false)
  const [finished, setFinished] = useState(false)

  // 인출 연습: 해설 덮어두기 토글 (원할 때 스스로 조문을 떠올린 뒤 해설 펼치기)
  const [hideExplanationFirst, setHideExplanationFirst] = useState(false)
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set())
  const [statuteOpen, setStatuteOpen] = useState(false)

  // 메모 편집 상태
  const [noteDraft, setNoteDraft] = useState('')
  const [noteSaving, setNoteSaving] = useState(false)
  const [noteSavedTick, setNoteSavedTick] = useState(false)

  // 경과/남은 시간
  const startMsRef = useRef<number>(Date.now())
  const [elapsedSec, setElapsedSec] = useState(0)
  const sessionLoggedRef = useRef(false)

  const current = questions[index]
  const currentProgress = current ? progressMap.get(current.id) : undefined
  const currentAttempt = current ? attempts[current.id] : undefined
  const currentMockPick = current ? mockChoices[current.id] : undefined
  const isGraded = isMock ? mockSubmitted : !!currentAttempt

  // 문항 이동 시 상태 동기화
  useEffect(() => {
    if (!current) return
    setStatuteOpen(false)
    setNoteSavedTick(false)
    setNoteDraft(progressMap.get(current.id)?.note ?? '')
    if (isMock && !mockSubmitted) {
      setSelectedChoice(mockChoices[current.id]?.choice ?? null)
      setConfidence(mockChoices[current.id]?.confidence ?? 'sure')
    } else if (attempts[current.id]) {
      setSelectedChoice(attempts[current.id].choice)
      setConfidence(attempts[current.id].confidence)
    } else {
      setSelectedChoice(null)
      setConfidence('sure')
    }
  }, [current, isMock, mockSubmitted, attempts, mockChoices, progressMap])

  // 타이머
  useEffect(() => {
    if (finished || (isMock && mockSubmitted)) return
    const timer = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startMsRef.current) / 1000))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [finished, isMock, mockSubmitted])

  const parsedExplanation = useMemo(
    () => (current ? parseExplanation(current.explanation) : null),
    [current]
  )

  const persistSession = useCallback(
    async (totalCount: number, correctCount: number) => {
      if (sessionLoggedRef.current || totalCount === 0) return
      sessionLoggedRef.current = true
      const durationSec = Math.max(1, Math.floor((Date.now() - startMsRef.current) / 1000))
      try {
        const res = await fetch('/api/exam4/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mode,
            examYear: year,
            subjectId,
            totalCount,
            correctCount,
            durationSec,
          }),
        })
        if (res.ok) {
          const data = (await res.json()) as { session?: Exam4Session }
          if (data.session) onSessionSaved(data.session)
        }
      } catch {
        // 세션 저장 실패는 학습 흐름을 막지 않는다.
      }
    },
    [mode, year, subjectId, onSessionSaved]
  )

  const handleSelectChoice = useCallback(
    (key: ChoiceKey) => {
      if (!current) return
      if (isGraded) return
      setSelectedChoice(key)
      if (isMock) {
        setMockChoices((prev) => ({ ...prev, [current.id]: { choice: key, confidence } }))
      }
    },
    [current, isGraded, isMock, confidence]
  )

  const handleChangeConfidence = useCallback(
    (level: ConfidenceLevel) => {
      setConfidence(level)
      if (isMock && !mockSubmitted && current && selectedChoice) {
        setMockChoices((prev) => ({ ...prev, [current.id]: { choice: selectedChoice, confidence: level } }))
      }
    },
    [isMock, mockSubmitted, current, selectedChoice]
  )

  const toggleEliminate = useCallback(
    (key: ChoiceKey, e: React.MouseEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (!current || isGraded) return
      setEliminated((prev) => {
        const nextSet = new Set(prev[current.id] ?? [])
        if (nextSet.has(key)) nextSet.delete(key)
        else nextSet.add(key)
        return { ...prev, [current.id]: nextSet }
      })
    },
    [current, isGraded]
  )

  const handleGradeSingle = useCallback(async () => {
    if (!current || !selectedChoice || submitting || isMock || currentAttempt) return
    setSubmitting(true)
    const isCorrect = selectedChoice === current.correct
    // 낙관적 반영으로 즉각 피드백
    setAttempts((prev) => ({
      ...prev,
      [current.id]: { choice: selectedChoice, confidence, isCorrect },
    }))
    try {
      const res = await fetch('/api/exam4/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          questionId: current.id,
          choice: selectedChoice,
          confidence,
        }),
      })
      if (res.ok) {
        const data = (await res.json()) as {
          progress?: Exam4Progress
          intervalDays?: number
        }
        if (data.progress) {
          onProgressUpdated(data.progress)
          setAttempts((prev) => ({
            ...prev,
            [current.id]: {
              choice: selectedChoice,
              confidence,
              isCorrect,
              intervalDays: data.intervalDays,
              box: data.progress?.box,
            },
          }))
        }
      }
    } finally {
      setSubmitting(false)
    }
  }, [current, selectedChoice, submitting, isMock, currentAttempt, confidence, onProgressUpdated])

  const handleSubmitMock = useCallback(async () => {
    if (!isMock || mockSubmitted || submitting) return
    const unanswered = questions.length - Object.keys(mockChoices).length
    if (
      unanswered > 0 &&
      elapsedSec < mockDurationSec &&
      !window.confirm(`아직 풀지 않은 ${unanswered}문항이 있습니다. 지금 제출하고 채점할까요?`)
    ) {
      return
    }

    setSubmitting(true)
    const gradedMap: Record<string, AttemptRecord> = {}
    let correctCnt = 0
    for (const q of questions) {
      const pick = mockChoices[q.id]
      if (pick) {
        const ok = pick.choice === q.correct
        if (ok) correctCnt++
        gradedMap[q.id] = { choice: pick.choice, confidence: pick.confidence, isCorrect: ok }
      }
    }
    setAttempts(gradedMap)
    setMockSubmitted(true)
    setFinished(true)

    // 답한 문항들을 서버에 병렬 배치 저장(간격반복 반영)
    const answeredEntries = questions.filter((q) => !!mockChoices[q.id])
    const BATCH = 8
    for (let i = 0; i < answeredEntries.length; i += BATCH) {
      const slice = answeredEntries.slice(i, i + BATCH)
      await Promise.all(
        slice.map(async (q) => {
          const pick = mockChoices[q.id]
          if (!pick) return
          try {
            const res = await fetch('/api/exam4/attempt', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                questionId: q.id,
                choice: pick.choice,
                confidence: pick.confidence,
              }),
            })
            if (res.ok) {
              const data = (await res.json()) as { progress?: Exam4Progress }
              if (data.progress) onProgressUpdated(data.progress)
            }
          } catch {
            // 개별 저장 실패 무시
          }
        })
      )
    }
    await persistSession(questions.length, correctCnt)
    setSubmitting(false)
  }, [
    isMock,
    mockSubmitted,
    submitting,
    questions,
    mockChoices,
    elapsedSec,
    mockDurationSec,
    onProgressUpdated,
    persistSession,
  ])

  // 모의고사 제한 시간 종료 시 자동 제출
  useEffect(() => {
    if (isMock && !mockSubmitted && elapsedSec >= mockDurationSec) {
      void handleSubmitMock()
    }
  }, [isMock, mockSubmitted, elapsedSec, mockDurationSec, handleSubmitMock])

  const handleToggleBookmark = useCallback(async () => {
    if (!current) return
    const nextBookmarked = !(progressMap.get(current.id)?.bookmarked ?? false)
    try {
      const res = await fetch('/api/exam4/progress', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: current.id, bookmarked: nextBookmarked }),
      })
      if (res.ok) {
        const data = (await res.json()) as { progress?: Exam4Progress }
        if (data.progress) onProgressUpdated(data.progress)
      }
    } catch {
      // ignore
    }
  }, [current, progressMap, onProgressUpdated])

  const handleSetWrongReason = useCallback(
    async (reason: WrongReason) => {
      if (!current) return
      const currentReason = progressMap.get(current.id)?.wrong_reason ?? null
      const nextReason = currentReason === reason ? null : reason
      try {
        const res = await fetch('/api/exam4/progress', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ questionId: current.id, wrongReason: nextReason }),
        })
        if (res.ok) {
          const data = (await res.json()) as { progress?: Exam4Progress }
          if (data.progress) onProgressUpdated(data.progress)
        }
      } catch {
        // ignore
      }
    },
    [current, progressMap, onProgressUpdated]
  )

  const handleSaveNote = useCallback(async () => {
    if (!current || noteSaving) return
    setNoteSaving(true)
    try {
      const res = await fetch('/api/exam4/progress', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ questionId: current.id, note: noteDraft.trim() }),
      })
      if (res.ok) {
        const data = (await res.json()) as { progress?: Exam4Progress }
        if (data.progress) onProgressUpdated(data.progress)
        setNoteSavedTick(true)
        setTimeout(() => setNoteSavedTick(false), 1800)
      }
    } finally {
      setNoteSaving(false)
    }
  }, [current, noteDraft, noteSaving, onProgressUpdated])

  const handleFinishStudy = useCallback(async () => {
    const answeredList = Object.values(attempts)
    const correctCnt = answeredList.filter((a) => a.isCorrect).length
    setFinished(true)
    if (answeredList.length > 0) {
      await persistSession(answeredList.length, correctCnt)
    }
  }, [attempts, persistSession])

  const goNext = useCallback(() => {
    if (index < questions.length - 1) {
      setIndex((i) => i + 1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else if (!isMock) {
      void handleFinishStudy()
    }
  }, [index, questions.length, isMock, handleFinishStudy])

  const goPrev = useCallback(() => {
    if (index > 0) {
      setIndex((i) => i - 1)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }, [index])

  // PC 키보드 단축키 (1~4 선지 선택, Enter 채점/다음, ←/→ 이동, B 북마크)
  useEffect(() => {
    if (finished) return
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.metaKey || e.ctrlKey || e.altKey) return

      if (e.key >= '1' && e.key <= '4') {
        const key = CHOICE_KEYS[Number(e.key) - 1]
        handleSelectChoice(key)
      } else if (e.key === 'Enter') {
        if (!isMock) {
          if (!currentAttempt && selectedChoice) void handleGradeSingle()
          else if (currentAttempt) goNext()
        } else if (index < questions.length - 1) {
          goNext()
        }
      } else if (e.key === 'ArrowRight') {
        if (index < questions.length - 1) goNext()
      } else if (e.key === 'ArrowLeft') {
        if (index > 0) goPrev()
      } else if (e.key.toLowerCase() === 'b') {
        void handleToggleBookmark()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    finished,
    handleSelectChoice,
    isMock,
    currentAttempt,
    selectedChoice,
    handleGradeSingle,
    goNext,
    goPrev,
    index,
    questions.length,
    handleToggleBookmark,
  ])

  // ── 세션 완료 / 모의고사 성적표 화면 ──
  if (finished) {
    const total = isMock ? questions.length : Object.keys(attempts).length
    const correctCnt = Object.values(attempts).filter((a) => a.isCorrect).length
    const score = total > 0 ? Math.round((correctCnt / total) * 100) : 0
    const wrongQuestions = questions.filter((q) => {
      const a = attempts[q.id]
      return isMock ? !a || !a.isCorrect : a && !a.isCorrect
    })
    const overconfidentCnt = Object.values(attempts).filter((a) => !a.isCorrect && a.confidence === 'sure').length
    const luckyGuessCnt = Object.values(attempts).filter((a) => a.isCorrect && a.confidence === 'guess').length

    // 과목별 성적 분석
    const bySubject = new Map<string, { name: string; total: number; correct: number }>()
    for (const q of questions) {
      const a = attempts[q.id]
      if (!isMock && !a) continue
      const row = bySubject.get(q.subject_id) ?? { name: q.subject_name, total: 0, correct: 0 }
      row.total++
      if (a?.isCorrect) row.correct++
      bySubject.set(q.subject_id, row)
    }

    return (
      <div className="max-w-[780px] mx-auto px-4 sm:px-6 py-6 space-y-5">
        <Card padding="lg" className="text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-primary-light text-primary-700 mb-3">
            <Sparkles size={26} aria-hidden="true" />
          </div>
          <p className="text-xs font-semibold text-primary-700 tracking-wide">
            {isMock ? '실전 모의고사 채점 완료' : '학습 세션 완료'}
          </p>
          <h2 className="text-2xl font-bold text-gray-900 mt-1">{title}</h2>
          <div className="mt-5 flex items-baseline justify-center gap-2">
            <span className="text-5xl font-bold text-primary-700 tabular-nums">{score}</span>
            <span className="text-lg font-semibold text-gray-600">점</span>
          </div>
          <p className="text-sm text-gray-600 mt-2">
            {total}문항 중 <strong className="text-gray-900">{correctCnt}문항 정답</strong> · 소요 시간{' '}
            {formatTimer(elapsedSec)}
          </p>

          {(overconfidentCnt > 0 || luckyGuessCnt > 0) && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {overconfidentCnt > 0 && (
                <Badge variant="error" size="md">
                  <AlertTriangle size={13} aria-hidden="true" />
                  과신 오답 {overconfidentCnt}건 (최우선 복습 등록)
                </Badge>
              )}
              {luckyGuessCnt > 0 && (
                <Badge variant="amber" size="md">
                  찍어서 맞힌 문항 {luckyGuessCnt}건 (내일 재복습 등록)
                </Badge>
              )}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {wrongQuestions.length > 0 && (
              <Button
                variant="primary"
                onClick={() => onRetryWrong(wrongQuestions)}
                icon={<RotateCcw size={16} />}
              >
                오답 {wrongQuestions.length}문항 바로 재도전
              </Button>
            )}
            {isMock && (
              <Button
                variant="secondary"
                onClick={() => {
                  setFinished(false)
                  setIndex(0)
                }}
                icon={<BookOpen size={16} />}
              >
                해설 하나씩 다시 보기
              </Button>
            )}
            <Button variant="ghost" onClick={onExit}>
              4급TEST 홈으로
            </Button>
          </div>
        </Card>

        {/* 과목별 성적표 */}
        {bySubject.size > 0 && (
          <Card padding="md">
            <h3 className="text-sm font-bold text-gray-900 mb-3">과목별 정답률</h3>
            <div className="space-y-3">
              {Array.from(bySubject.values()).map((s) => {
                const pct = s.total > 0 ? Math.round((s.correct / s.total) * 100) : 0
                return (
                  <div key={s.name}>
                    <div className="flex items-center justify-between text-xs mb-1">
                      <span className="font-semibold text-gray-800">{s.name}</span>
                      <span className="text-gray-600 tabular-nums">
                        {s.correct}/{s.total} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={clsx(
                          'h-full rounded-full transition-all',
                          pct >= 80
                            ? 'bg-status-success'
                            : pct >= 60
                              ? 'bg-primary-500'
                              : 'bg-status-error'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        )}
      </div>
    )
  }

  if (!current) {
    return (
      <div className="max-w-[720px] mx-auto px-4 py-12 text-center">
        <Card padding="lg">
          <p className="font-semibold text-gray-900">출제할 문항이 없습니다.</p>
          <p className="text-sm text-gray-600 mt-1">다른 학습 모드나 과목을 선택해 보세요.</p>
          <Button variant="secondary" className="mt-4" onClick={onExit}>
            돌아가기
          </Button>
        </Card>
      </div>
    )
  }

  const answeredCount = isMock ? Object.keys(mockChoices).length : Object.keys(attempts).length
  const progressPct = Math.round(((index + 1) / questions.length) * 100)
  const remainingSec = Math.max(0, mockDurationSec - elapsedSec)
  const isBookmarked = currentProgress?.bookmarked ?? false
  const currentEliminated = eliminated[current.id] ?? new Set<ChoiceKey>()
  const shouldShowExplanation =
    isGraded && (!hideExplanationFirst || revealedIds.has(current.id))

  return (
    <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-4 sm:py-6 pb-28 md:pb-10 space-y-4">
      {/* 상단 세션 바 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 hover:text-gray-900"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          4급TEST 홈
        </button>

        <div className="flex items-center gap-2">
          {isMock && !mockSubmitted ? (
            <Badge variant={remainingSec <= 300 ? 'error' : 'primary'} size="md">
              <Clock size={13} aria-hidden="true" />
              남은 시간 {formatTimer(remainingSec)}
            </Badge>
          ) : (
            <span className="text-xs text-gray-500 tabular-nums">{formatTimer(elapsedSec)}</span>
          )}

          {!isMock && (
            <button
              type="button"
              onClick={() => setHideExplanationFirst((v) => !v)}
              title="채점 후 해설을 먼저 가려두고 스스로 조문을 떠올려 보는 인출 연습 모드"
              className={clsx(
                'inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border text-xs font-medium transition-colors',
                hideExplanationFirst
                  ? 'bg-primary-light border-primary-500/40 text-primary-700'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
              )}
            >
              {hideExplanationFirst ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden sm:inline">인출 연습</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowNavGrid((v) => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-btn border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50"
          >
            <Grid2x2 size={14} aria-hidden="true" />
            {index + 1} / {questions.length}
          </button>
        </div>
      </div>

      {/* 타이틀 + 진도 바 */}
      <div>
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-gray-900 truncate">{title}</h2>
            {subtitle && <p className="text-xs text-gray-500 truncate">{subtitle}</p>}
          </div>
          <span className="text-xs font-medium text-gray-600 shrink-0 tabular-nums">
            풀이 {answeredCount}/{questions.length}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-gray-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-primary-600 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 문항 번호 점프 그리드 */}
      {showNavGrid && (
        <Card padding="sm" className="bg-surface-soft">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs font-semibold text-gray-700">문항 바로 이동</p>
            <button
              type="button"
              onClick={() => setShowNavGrid(false)}
              className="text-xs text-gray-500 hover:text-gray-800"
            >
              닫기
            </button>
          </div>
          <div className="grid grid-cols-8 sm:grid-cols-10 gap-1.5 max-h-48 overflow-y-auto">
            {questions.map((q, idx) => {
              const att = attempts[q.id]
              const mockP = mockChoices[q.id]
              const active = idx === index
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    setIndex(idx)
                    setShowNavGrid(false)
                  }}
                  className={clsx(
                    'h-8 rounded-btn text-xs font-semibold border transition-colors tabular-nums',
                    active && 'ring-2 ring-primary-600 ring-offset-1',
                    att
                      ? att.isCorrect
                        ? 'bg-status-success-light border-status-success/40 text-status-success-ink'
                        : 'bg-status-error-light border-status-error/40 text-status-error-ink'
                      : mockP
                        ? 'bg-primary-light border-primary-500/40 text-primary-700'
                        : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                  )}
                >
                  {idx + 1}
                </button>
              )
            })}
          </div>
        </Card>
      )}

      {/* 문항 카드 */}
      <Card padding="lg" className="space-y-5">
        {/* 문항 메타 헤더 */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge variant="primary">
              {current.exam_year} · {current.subject_name}
            </Badge>
            <Badge variant="default">원문항 #{current.question_num}</Badge>
            {currentProgress && currentProgress.attempts > 0 && (
              <Badge variant={currentProgress.box >= 4 ? 'success' : 'info'}>
                {LEITNER_BOX_LABELS[currentProgress.box] ?? `${currentProgress.box}단계`}
              </Badge>
            )}
            {currentProgress?.overconfident_wrong && (
              <Badge variant="error">
                <AlertTriangle size={11} aria-hidden="true" />
                과신 오답 주의
              </Badge>
            )}
            {currentProgress && currentProgress.wrong_count >= 2 && currentProgress.box < 4 && (
              <Badge variant="amber">
                <Flame size={11} aria-hidden="true" />
                취약 ({currentProgress.wrong_count}회 오답)
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleBookmark}
            aria-label={isBookmarked ? '북마크 해제' : '북마크 추가'}
            className={clsx(
              'inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border text-xs font-medium transition-colors',
              isBookmarked
                ? 'bg-accent-amber-light border-accent-amber/40 text-accent-amber-ink'
                : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
            )}
          >
            <Bookmark size={14} className={isBookmarked ? 'fill-current' : ''} aria-hidden="true" />
            {isBookmarked ? '별표됨' : '별표'}
          </button>
        </div>

        {/* 문제 본문 */}
        <div className="text-[15px] sm:text-base font-semibold text-gray-900 leading-relaxed whitespace-pre-wrap break-keep">
          <span className="text-primary-700 mr-1.5">Q{index + 1}.</span>
          {current.question}
        </div>

        {/* 4지 선지 */}
        <div className="space-y-2.5" role="radiogroup" aria-label="정답 선택">
          {CHOICE_KEYS.map((key, i) => {
            const text =
              key === 'a'
                ? current.choice_a
                : key === 'b'
                  ? current.choice_b
                  : key === 'c'
                    ? current.choice_c
                    : current.choice_d
            const isSelected = (isMock && !mockSubmitted ? currentMockPick?.choice : selectedChoice) === key
            const isCorrectAnswer = current.correct === key
            const isCrossedOut = currentEliminated.has(key)

            let styleClass = 'bg-white border-gray-200 text-gray-800 hover:border-primary-500/60 hover:bg-primary-50/40'
            if (isGraded) {
              if (isCorrectAnswer) {
                styleClass = 'bg-status-success-light border-status-success text-gray-900 ring-1 ring-status-success/40'
              } else if (isSelected && !isCorrectAnswer) {
                styleClass = 'bg-status-error-light border-status-error text-gray-900'
              } else {
                styleClass = 'bg-white border-gray-200 text-gray-500 opacity-75'
              }
            } else if (isSelected) {
              styleClass = 'bg-primary-50 border-primary-600 text-gray-900 ring-1 ring-primary-600/30'
            }

            return (
              <div
                key={key}
                onContextMenu={(e) => toggleEliminate(key, e)}
                className={clsx(
                  'group relative flex items-start gap-3 p-3.5 sm:p-4 rounded-card border transition-all cursor-pointer select-none',
                  styleClass
                )}
                onClick={() => handleSelectChoice(key)}
                role="radio"
                aria-checked={isSelected}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === ' ' || e.key === 'Enter') {
                    e.preventDefault()
                    handleSelectChoice(key)
                  }
                }}
              >
                <span
                  className={clsx(
                    'w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 border',
                    isGraded && isCorrectAnswer
                      ? 'bg-status-success text-white border-status-success'
                      : isGraded && isSelected && !isCorrectAnswer
                        ? 'bg-status-error text-white border-status-error'
                        : isSelected
                          ? 'bg-primary-600 text-white border-primary-600'
                          : 'bg-surface-soft text-gray-700 border-gray-300'
                  )}
                >
                  {isGraded && isCorrectAnswer ? (
                    <Check size={14} />
                  ) : isGraded && isSelected && !isCorrectAnswer ? (
                    <X size={14} />
                  ) : (
                    i + 1
                  )}
                </span>

                <span
                  className={clsx(
                    'flex-1 text-sm sm:text-[15px] leading-relaxed break-keep',
                    !isGraded && isCrossedOut && 'line-through text-gray-400'
                  )}
                >
                  {text}
                </span>

                {!isGraded && (
                  <button
                    type="button"
                    onClick={(e) => toggleEliminate(key, e)}
                    title={isCrossedOut ? '소거 취소' : '오답 소거(줄 긋기)'}
                    aria-label={isCrossedOut ? `${i + 1}번 소거 취소` : `${i + 1}번 오답 소거`}
                    className={clsx(
                      'shrink-0 w-7 h-7 rounded-btn flex items-center justify-center text-xs transition-colors',
                      isCrossedOut
                        ? 'bg-gray-200 text-gray-700'
                        : 'text-gray-400 opacity-60 hover:opacity-100 hover:bg-gray-100'
                    )}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* 메타인지 확신도(CBM) 선택 + 채점 버튼 */}
        {!isGraded && (
          <div className="pt-2 border-t border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-gray-600 mr-1">확신도</span>
              {(['sure', 'unsure', 'guess'] as ConfidenceLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => handleChangeConfidence(lvl)}
                  title={CONFIDENCE_META[lvl].hint}
                  className={clsx(
                    'h-8 px-3 rounded-full text-xs font-semibold border transition-colors',
                    confidence === lvl
                      ? lvl === 'sure'
                        ? 'bg-status-success-light border-status-success/50 text-status-success-ink'
                        : lvl === 'unsure'
                          ? 'bg-accent-amber-light border-accent-amber/50 text-accent-amber-ink'
                          : 'bg-status-error-light border-status-error/50 text-status-error-ink'
                      : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                  )}
                >
                  {CONFIDENCE_META[lvl].label}
                </button>
              ))}
              <span className="hidden md:inline text-[11px] text-gray-500 ml-1">
                · {CONFIDENCE_META[confidence].hint}
              </span>
            </div>

            {!isMock && (
              <Button
                variant="primary"
                size="md"
                disabled={!selectedChoice}
                loading={submitting}
                onClick={handleGradeSingle}
                className="w-full sm:w-auto shrink-0"
              >
                정답 확인
              </Button>
            )}
          </div>
        )}

        {/* 채점 피드백 배너 */}
        {isGraded && currentAttempt && (
          <div
            className={clsx(
              'rounded-card p-3.5 border flex items-start gap-2.5',
              currentAttempt.isCorrect
                ? currentAttempt.confidence === 'guess'
                  ? 'bg-accent-amber-light border-accent-amber/40 text-accent-amber-ink'
                  : 'bg-status-success-light border-status-success/40 text-status-success-ink'
                : 'bg-status-error-light border-status-error/40 text-status-error-ink'
            )}
          >
            {currentAttempt.isCorrect ? (
              <CheckCircle2 size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle size={18} className="shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="text-sm leading-relaxed">
              <p className="font-bold">
                {currentAttempt.isCorrect
                  ? currentAttempt.confidence === 'guess'
                    ? `정답 (${CHOICE_LABELS[current.correct]}) — 찍어서 맞힌 문항입니다`
                    : `정답입니다! (${CHOICE_LABELS[current.correct]})`
                  : currentAttempt.confidence === 'sure'
                    ? `과신 오답 주의! 정답은 ${CHOICE_LABELS[current.correct]}입니다`
                    : `오답입니다. 정답은 ${CHOICE_LABELS[current.correct]}입니다`}
              </p>
              <p className="text-xs opacity-90 mt-0.5">
                {currentAttempt.isCorrect
                  ? currentAttempt.confidence === 'guess'
                    ? '운 좋게 맞힌 착각을 막기 위해 1일 후 복습 큐에 등록되었습니다.'
                    : currentAttempt.intervalDays
                      ? `간격반복 ${currentAttempt.box ?? 1}단계 · 다음 복습 예정: ${currentAttempt.intervalDays}일 후`
                      : '학습 기록이 계정에 저장되었습니다.'
                  : currentAttempt.confidence === 'sure'
                    ? '확신했지만 틀린 오개념 문항입니다. 아래 오답 원인을 체크하고 오늘 바로 재복습하세요.'
                    : '오늘 즉시 복습(0단계) 큐에 자동 등록되었습니다.'}
              </p>
            </div>
          </div>
        )}

        {/* 인출 연습: 해설 펼치기 버튼 */}
        {isGraded && !shouldShowExplanation && (
          <div className="rounded-card border border-dashed border-primary-500/40 bg-primary-50/50 p-4 text-center">
            <p className="text-sm font-medium text-gray-800">
              해설을 보기 전에 <strong>핵심 조문과 정답 근거</strong>를 머릿속으로 먼저 떠올려 보세요.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={() => setRevealedIds((prev) => new Set(prev).add(current.id))}
              icon={<Eye size={14} />}
            >
              해설 펼치기
            </Button>
          </div>
        )}

        {/* 구조화된 해설 섹션 */}
        {shouldShowExplanation && parsedExplanation && (
          <div className="rounded-card border border-gray-200 bg-surface-soft p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-gray-900">해설 및 법령 근거</h3>
              {current.law_url && (
                <a
                  href={current.law_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
                >
                  국가법령정보센터 원문
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              )}
            </div>

            {parsedExplanation.lawRef && (
              <div className="text-xs font-semibold text-primary-700 bg-primary-light px-3 py-1.5 rounded-btn inline-block">
                근거: {parsedExplanation.lawRef}
              </div>
            )}

            {parsedExplanation.correctReason && (
              <div className="rounded-btn bg-white border border-gray-200 p-3.5">
                <p className="text-xs font-bold text-status-success-ink mb-1">정답 이유</p>
                <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                  {parsedExplanation.correctReason}
                </p>
              </div>
            )}

            {parsedExplanation.wrongAnalysis && (
              <div className="rounded-btn bg-white border border-gray-200 p-3.5">
                <p className="text-xs font-bold text-gray-700 mb-1">오답 선지 분석</p>
                <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {parsedExplanation.wrongAnalysis}
                </p>
              </div>
            )}

            {parsedExplanation.rawFallback && (
              <p className="text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                {parsedExplanation.rawFallback}
              </p>
            )}

            {parsedExplanation.statuteText && (
              <div className="border-t border-gray-200 pt-2.5">
                <button
                  type="button"
                  onClick={() => setStatuteOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gray-700 hover:text-primary-700"
                >
                  {statuteOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                  관련 조문 원문 {statuteOpen ? '접기' : '펼쳐보기'}
                </button>
                {statuteOpen && (
                  <pre className="mt-2 p-3 rounded-btn bg-white border border-gray-200 text-xs text-gray-700 leading-relaxed whitespace-pre-wrap font-sans">
                    {parsedExplanation.statuteText}
                  </pre>
                )}
              </div>
            )}

            {/* 오답 원인 태그 + 내 한줄 오답 메모 */}
            <div className="border-t border-gray-200 pt-3.5 space-y-3">
              {currentAttempt && !currentAttempt.isCorrect && (
                <div>
                  <p className="text-xs font-semibold text-gray-700 mb-1.5">
                    왜 틀렸나요? (오답 원인 1탭 기록)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(WRONG_REASON_META) as WrongReason[]).map((reason) => {
                      const active = currentProgress?.wrong_reason === reason
                      return (
                        <button
                          key={reason}
                          type="button"
                          onClick={() => handleSetWrongReason(reason)}
                          title={WRONG_REASON_META[reason].desc}
                          className={clsx(
                            'h-7 px-2.5 rounded-full text-xs font-medium border transition-colors',
                            active
                              ? 'bg-primary-600 border-primary-600 text-white'
                              : 'bg-white border-gray-200 text-gray-700 hover:border-primary-500'
                          )}
                        >
                          {WRONG_REASON_META[reason].label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="exam4-note" className="block text-xs font-semibold text-gray-700 mb-1">
                  내 한줄 정리 메모 (다음 복습 때 함께 보입니다)
                </label>
                <div className="flex gap-2">
                  <input
                    id="exam4-note"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value.slice(0, 400))}
                    placeholder="예: 경미한 사항은 대통령령 X → 농림축산식품부령!"
                    className="flex-1 min-w-0 h-9 px-3 rounded-btn border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={noteSaving}
                    onClick={handleSaveNote}
                    icon={noteSavedTick ? <Check size={14} /> : <Save size={14} />}
                    className="shrink-0 h-9"
                  >
                    {noteSavedTick ? '저장됨' : '저장'}
                  </Button>
                </div>
              </div>
            </div>
          </div>
        )}
      </Card>

      {/* 하단 네비게이션 바 (모바일 엄지 최적화 + 데스크톱 정돈) */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <Button variant="secondary" size="md" disabled={index === 0} onClick={goPrev} icon={<ArrowLeft size={16} />}>
          이전
        </Button>

        <span className="hidden sm:inline text-xs text-gray-500">
          단축키: 1~4 선택 · Enter {isGraded ? '다음' : '확인'} · B 별표 · 우클릭 소거
        </span>

        {isMock && !mockSubmitted ? (
          index === questions.length - 1 ? (
            <Button variant="primary" size="md" loading={submitting} onClick={handleSubmitMock}>
              모의고사 제출 ({answeredCount}/{questions.length})
            </Button>
          ) : (
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="md" loading={submitting} onClick={handleSubmitMock}>
                즉시 제출
              </Button>
              <Button variant="primary" size="md" onClick={goNext}>
                다음
                <ArrowRight size={16} />
              </Button>
            </div>
          )
        ) : index === questions.length - 1 ? (
          <Button variant="primary" size="md" onClick={handleFinishStudy}>
            학습 완료 · 결과 보기
          </Button>
        ) : (
          <Button variant={isGraded ? 'primary' : 'secondary'} size="md" onClick={goNext}>
            다음 문항
            <ArrowRight size={16} />
          </Button>
        )}
      </div>
    </div>
  )
}
