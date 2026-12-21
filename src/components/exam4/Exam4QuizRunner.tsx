'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BarChart3,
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
  PenLine,
  RotateCcw,
  Save,
  Send,
  SkipForward,
  Sparkles,
  X,
  XCircle,
  Zap,
} from 'lucide-react'
import { clsx } from 'clsx'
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
const INSTANT_GRADE_STORAGE_KEY = 'exam4_instant_grade'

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
  mode,
  year,
  subjectId,
  questions,
  progressMap,
  mockDurationSec = 50 * 60,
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

  // 1탭 즉시 채점 모드 (학습 모드에서 선지 누르면 바로 채점)
  const [instantGrade, setInstantGrade] = useState(false)
  useEffect(() => {
    try {
      if (window.localStorage.getItem(INSTANT_GRADE_STORAGE_KEY) === '1') {
        setInstantGrade(true)
      }
    } catch {
      // ignore
    }
  }, [])

  const toggleInstantGrade = useCallback(() => {
    setInstantGrade((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(INSTANT_GRADE_STORAGE_KEY, next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }, [])

  // 인출 연습: 해설 덮어두기 토글
  const [hideExplanationFirst, setHideExplanationFirst] = useState(false)
  const [revealedIds, setRevealedIds] = useState<Set<string>>(() => new Set())
  const [statuteOpen, setStatuteOpen] = useState(false)

  // 메모 편집 상태 (기존 메모가 없을 때는 + 메모 버튼으로 접어둠)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteOpen, setNoteOpen] = useState(false)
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
    const savedNote = progressMap.get(current.id)?.note ?? ''
    setNoteDraft(savedNote)
    setNoteOpen(savedNote.trim().length > 0)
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

  const gradeChoice = useCallback(
    async (choiceKey: ChoiceKey) => {
      if (!current || submitting || isMock || currentAttempt) return
      setSubmitting(true)
      const isCorrect = choiceKey === current.correct
      setAttempts((prev) => ({
        ...prev,
        [current.id]: { choice: choiceKey, confidence, isCorrect },
      }))
      try {
        const res = await fetch('/api/exam4/attempt', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            questionId: current.id,
            choice: choiceKey,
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
                choice: choiceKey,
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
    },
    [current, submitting, isMock, currentAttempt, confidence, onProgressUpdated]
  )

  const handleGradeSingle = useCallback(async () => {
    if (!selectedChoice) return
    await gradeChoice(selectedChoice)
  }, [selectedChoice, gradeChoice])

  const handleSelectChoice = useCallback(
    (key: ChoiceKey) => {
      if (!current || isGraded) return
      if (isMock) {
        setSelectedChoice(key)
        setMockChoices((prev) => ({ ...prev, [current.id]: { choice: key, confidence } }))
        return
      }
      // 1탭 즉시 채점 모드이거나, 이미 고른 선지를 한 번 더 누르면 바로 채점
      if (instantGrade || selectedChoice === key) {
        setSelectedChoice(key)
        void gradeChoice(key)
        return
      }
      setSelectedChoice(key)
    },
    [current, isGraded, isMock, confidence, instantGrade, selectedChoice, gradeChoice]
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

  // CBT: 다음 미풀이 문항으로 1-탭 점프
  const jumpNextUnanswered = useCallback(() => {
    if (!isMock || mockSubmitted) return
    for (let offset = 1; offset <= questions.length; offset++) {
      const idx = (index + offset) % questions.length
      if (!mockChoices[questions[idx].id]) {
        setIndex(idx)
        window.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
    }
  }, [isMock, mockSubmitted, questions, index, mockChoices])

  // PC 키보드 단축키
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
      <div className="max-w-[740px] mx-auto px-3 sm:px-5 py-4 space-y-3.5">
        <div className="rounded-card border border-gray-200 bg-white p-5 text-center space-y-3">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-primary-light text-primary-700">
            <Sparkles size={22} aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold text-primary-700">
              {isMock ? '실전 CBT 채점 완료' : '학습 세션 완료'}
            </p>
            <h2 className="text-lg font-bold text-gray-900 mt-0.5">{title}</h2>
          </div>

          <div className="flex items-baseline justify-center gap-1.5">
            <span className="text-4xl font-bold text-primary-700 tabular-nums">{score}</span>
            <span className="text-base font-semibold text-gray-500">점</span>
          </div>
          <p className="text-xs text-gray-600 tabular-nums">
            {total}문항 중 <strong className="text-gray-900">{correctCnt}문항 정답</strong> · 소요 {formatTimer(elapsedSec)}
          </p>

          {(overconfidentCnt > 0 || luckyGuessCnt > 0) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              {overconfidentCnt > 0 && (
                <Badge variant="error">
                  <AlertTriangle size={12} aria-hidden="true" />
                  과신 오답 {overconfidentCnt}건
                </Badge>
              )}
              {luckyGuessCnt > 0 && <Badge variant="amber">찍은 정답 {luckyGuessCnt}건 (내일 복습)</Badge>}
            </div>
          )}

          <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
            {wrongQuestions.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onRetryWrong(wrongQuestions)}
                icon={<RotateCcw size={14} />}
              >
                오답 {wrongQuestions.length}문항 재도전
              </Button>
            )}
            {isMock && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setFinished(false)
                  setIndex(0)
                }}
                icon={<BookOpen size={14} />}
              >
                해설 다시 보기
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onExit}>
              홈으로
            </Button>
          </div>
        </div>

        {bySubject.size > 0 && (
          <div className="rounded-card border border-gray-200 bg-white p-4 space-y-2.5">
            <h3 className="text-xs font-bold text-gray-800">과목별 성적표</h3>
            <div className="space-y-2">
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
                    <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className={clsx(
                          'h-full rounded-full transition-all',
                          pct >= 80 ? 'bg-status-success' : pct >= 60 ? 'bg-primary-500' : 'bg-status-error'
                        )}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  if (!current) {
    return (
      <div className="max-w-[720px] mx-auto px-3 py-8 text-center">
        <div className="rounded-card border border-gray-200 bg-white p-6">
          <p className="font-semibold text-gray-900 text-sm">출제할 문항이 없습니다.</p>
          <p className="text-xs text-gray-500 mt-1">다른 학습 모드나 과목을 선택해 보세요.</p>
          <Button variant="secondary" size="sm" className="mt-4" onClick={onExit}>
            돌아가기
          </Button>
        </div>
      </div>
    )
  }

  const answeredCount = isMock ? Object.keys(mockChoices).length : Object.keys(attempts).length
  const unansweredCount = questions.length - answeredCount
  const progressPct = Math.round(((index + 1) / questions.length) * 100)
  const remainingSec = Math.max(0, mockDurationSec - elapsedSec)
  const isBookmarked = currentProgress?.bookmarked ?? false
  const currentEliminated = eliminated[current.id] ?? new Set<ChoiceKey>()
  const shouldShowExplanation = isGraded && (!hideExplanationFirst || revealedIds.has(current.id))

  return (
    <div className="max-w-[920px] mx-auto px-3 sm:px-5 pt-2.5 pb-6 space-y-2.5">
      {/* 1. 컴팩트 상단 1줄 헤더 + 슬림 진도바 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onExit}
              aria-label="3급TEST 홈으로 돌아가기"
              className="inline-flex items-center justify-center w-8 h-8 rounded-btn border border-gray-200 bg-white text-gray-600 hover:text-gray-900 shrink-0"
            >
              <ArrowLeft size={15} />
            </button>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold text-gray-900 truncate">{title}</h2>
              <p className="text-[11px] text-gray-500 tabular-nums">
                풀이 {answeredCount}/{questions.length}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isMock && !mockSubmitted ? (
              <Badge variant={remainingSec <= 300 ? 'error' : 'primary'}>
                <Clock size={12} aria-hidden="true" />
                {formatTimer(remainingSec)}
              </Badge>
            ) : (
              <span className="hidden min-[380px]:inline text-[11px] text-gray-500 tabular-nums">
                {formatTimer(elapsedSec)}
              </span>
            )}

            {/* 학습 모드: 1탭 즉시채점 토글 */}
            {!isMock && (
              <button
                type="button"
                onClick={toggleInstantGrade}
                title="켜면 선지를 1번 누르는 즉시 채점합니다"
                className={clsx(
                  'inline-flex items-center gap-1 h-7 px-2 rounded-btn border text-[11px] font-semibold transition-colors',
                  instantGrade
                    ? 'bg-primary-light border-primary-500/50 text-primary-700'
                    : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                )}
              >
                <Zap size={12} className={instantGrade ? 'fill-current' : ''} aria-hidden="true" />
                <span className="hidden min-[380px]:inline">1탭</span>
              </button>
            )}

            {/* 학습 모드: 인출 연습 토글 */}
            {!isMock && (
              <button
                type="button"
                onClick={() => setHideExplanationFirst((v) => !v)}
                title="채점 후 해설을 먼저 가려두는 인출 연습"
                aria-label="인출 연습 토글"
                className={clsx(
                  'inline-flex items-center justify-center w-7 h-7 sm:w-auto sm:px-2 sm:gap-1 rounded-btn border text-[11px] font-semibold transition-colors',
                  hideExplanationFirst
                    ? 'bg-primary-light border-primary-500/50 text-primary-700'
                    : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                )}
              >
                {hideExplanationFirst ? <EyeOff size={13} /> : <Eye size={13} />}
                <span className="hidden sm:inline">인출</span>
              </button>
            )}

            {/* 문항 번호표 토글 */}
            <button
              type="button"
              onClick={() => setShowNavGrid((v) => !v)}
              className={clsx(
                'inline-flex items-center gap-1 h-7 px-2 rounded-btn border text-[11px] font-bold tabular-nums transition-colors',
                showNavGrid
                  ? 'bg-primary-light border-primary-500/50 text-primary-700'
                  : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
              )}
            >
              <Grid2x2 size={13} aria-hidden="true" />
              {index + 1}/{questions.length}
            </button>
          </div>
        </div>

        <div className="h-1 rounded-full bg-gray-200 overflow-hidden">
          <div
            className="h-full rounded-full bg-primary-600 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* 문항 번호 점프 그리드 */}
      {showNavGrid && (
        <div className="rounded-card border border-gray-200 bg-white p-3 space-y-2 shadow-card">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-gray-800">문항 바로 이동</span>
            <button type="button" onClick={() => setShowNavGrid(false)} className="text-gray-400 hover:text-gray-700">
              <X size={14} />
            </button>
          </div>
          <div className="grid grid-cols-8 sm:grid-cols-10 lg:grid-cols-12 gap-1 max-h-44 overflow-y-auto">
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
                    'h-7 rounded-[6px] text-xs font-semibold border transition-colors tabular-nums',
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
        </div>
      )}

      {/* 2. 컴팩트 문항 카드 */}
      <div className="rounded-card border border-gray-200 bg-white p-3.5 sm:p-5 space-y-3">
        {/* 메타 헤더 */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            <Badge variant="primary">
              {current.subject_name} #{current.question_num}
            </Badge>
            {currentProgress && currentProgress.attempts > 0 && (
              <Badge variant={currentProgress.box >= 4 ? 'success' : 'info'}>
                {LEITNER_BOX_LABELS[currentProgress.box] ?? `${currentProgress.box}단계`}
              </Badge>
            )}
            {currentProgress?.overconfident_wrong && (
              <Badge variant="error">
                <AlertTriangle size={10} aria-hidden="true" />
                과신
              </Badge>
            )}
            {currentProgress && currentProgress.wrong_count >= 2 && currentProgress.box < 4 && (
              <Badge variant="amber">
                <Flame size={10} aria-hidden="true" />
                {currentProgress.wrong_count}회 오답
              </Badge>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleBookmark}
            aria-label={isBookmarked ? '별표 해제' : '별표 추가'}
            className={clsx(
              'inline-flex items-center justify-center w-7 h-7 sm:w-auto sm:px-2 sm:gap-1 rounded-btn border text-xs font-medium shrink-0 transition-colors',
              isBookmarked
                ? 'bg-accent-amber-light border-accent-amber/40 text-accent-amber-ink'
                : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
            )}
          >
            <Bookmark size={13} className={isBookmarked ? 'fill-current' : ''} aria-hidden="true" />
            <span className="hidden sm:inline">{isBookmarked ? '별표됨' : '별표'}</span>
          </button>
        </div>

        {/* 문제 본문 */}
        <div className="text-[15px] sm:text-base font-semibold text-gray-900 leading-snug whitespace-pre-wrap break-keep">
          <span className="text-primary-700 mr-1.5">Q{index + 1}.</span>
          {current.question}
        </div>

        {/* 4지 선지 */}
        <div className="space-y-2" role="radiogroup" aria-label="정답 선택">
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
                  'group relative flex items-start gap-2.5 p-2.5 sm:p-3 rounded-card border transition-all cursor-pointer select-none',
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
                    <Check size={13} />
                  ) : isGraded && isSelected && !isCorrectAnswer ? (
                    <X size={13} />
                  ) : (
                    i + 1
                  )}
                </span>

                <span
                  className={clsx(
                    'flex-1 text-sm leading-snug break-keep pt-0.5',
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
                      'shrink-0 w-6 h-6 rounded-btn flex items-center justify-center transition-colors',
                      isCrossedOut
                        ? 'bg-gray-200 text-gray-700'
                        : 'text-gray-400 opacity-55 hover:opacity-100 hover:bg-gray-100'
                    )}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* 채점 피드백 배너 */}
        {isGraded && currentAttempt && (
          <div
            className={clsx(
              'rounded-card px-3 py-2.5 border flex items-start gap-2',
              currentAttempt.isCorrect
                ? currentAttempt.confidence === 'guess'
                  ? 'bg-accent-amber-light border-accent-amber/40 text-accent-amber-ink'
                  : 'bg-status-success-light border-status-success/40 text-status-success-ink'
                : 'bg-status-error-light border-status-error/40 text-status-error-ink'
            )}
          >
            {currentAttempt.isCorrect ? (
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="text-xs leading-relaxed">
              <p className="font-bold">
                {currentAttempt.isCorrect
                  ? currentAttempt.confidence === 'guess'
                    ? `정답 (${CHOICE_LABELS[current.correct]}) · 찍은 문항 (내일 재복습)`
                    : `정답! (${CHOICE_LABELS[current.correct]})`
                  : currentAttempt.confidence === 'sure'
                    ? `과신 오답! 정답은 ${CHOICE_LABELS[current.correct]}`
                    : `오답 · 정답은 ${CHOICE_LABELS[current.correct]}`}
              </p>
              <p className="opacity-85">
                {currentAttempt.isCorrect
                  ? currentAttempt.intervalDays
                    ? `${currentAttempt.box ?? 1}단계 · ${currentAttempt.intervalDays}일 후 재출제`
                    : '계정에 기록되었습니다.'
                  : '오늘 즉시 복습 큐(0단계)에 등록되었습니다.'}
              </p>
            </div>
          </div>
        )}

        {/* 인출 연습: 해설 펼치기 */}
        {isGraded && !shouldShowExplanation && (
          <div className="rounded-card border border-dashed border-primary-500/40 bg-primary-50/50 p-3 text-center">
            <p className="text-xs font-medium text-gray-700">
              해설을 보기 전에 <strong>핵심 조문</strong>을 먼저 떠올려 보세요.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2 h-7 text-xs"
              onClick={() => setRevealedIds((prev) => new Set(prev).add(current.id))}
              icon={<Eye size={13} />}
            >
              해설 펼치기
            </Button>
          </div>
        )}

        {/* 구조화된 해설 섹션 */}
        {shouldShowExplanation && parsedExplanation && (
          <div className="rounded-card border border-gray-200 bg-surface-soft p-3 sm:p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-bold text-gray-900">해설 및 근거</span>
              {current.law_url && (
                <a
                  href={current.law_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:underline"
                >
                  법령 원문
                  <ExternalLink size={11} aria-hidden="true" />
                </a>
              )}
            </div>

            {parsedExplanation.lawRef && (
              <div className="text-[11px] font-semibold text-primary-700 bg-primary-light px-2.5 py-1 rounded-btn inline-block">
                {parsedExplanation.lawRef}
              </div>
            )}

            {parsedExplanation.correctReason && (
              <div className="rounded-btn bg-white border border-gray-200 p-2.5">
                <p className="text-[11px] font-bold text-status-success-ink mb-0.5">정답 이유</p>
                <p className="text-xs sm:text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                  {parsedExplanation.correctReason}
                </p>
              </div>
            )}

            {parsedExplanation.wrongAnalysis && (
              <div className="rounded-btn bg-white border border-gray-200 p-2.5">
                <p className="text-[11px] font-bold text-gray-600 mb-0.5">오답 분석</p>
                <p className="text-xs sm:text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                  {parsedExplanation.wrongAnalysis}
                </p>
              </div>
            )}

            {parsedExplanation.rawFallback && (
              <p className="text-xs sm:text-sm text-gray-800 leading-relaxed whitespace-pre-wrap">
                {parsedExplanation.rawFallback}
              </p>
            )}

            {parsedExplanation.statuteText && (
              <div className="border-t border-gray-200 pt-2">
                <button
                  type="button"
                  onClick={() => setStatuteOpen((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-gray-600 hover:text-primary-700"
                >
                  {statuteOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  관련 조문 원문 {statuteOpen ? '접기' : '보기'}
                </button>
                {statuteOpen && (
                  <pre className="mt-1.5 p-2.5 rounded-btn bg-white border border-gray-200 text-xs text-gray-700 leading-relaxed whitespace-pre-wrap font-sans">
                    {parsedExplanation.statuteText}
                  </pre>
                )}
              </div>
            )}

            {/* 오답 원인 1탭 태그 + 접이식 한줄 메모 */}
            <div className="border-t border-gray-200 pt-2.5 space-y-2">
              {currentAttempt && !currentAttempt.isCorrect && (
                <div className="flex items-center gap-1 flex-wrap">
                  <span className="text-[11px] font-semibold text-gray-500 mr-1">오답 원인</span>
                  {(Object.keys(WRONG_REASON_META) as WrongReason[]).map((reason) => {
                    const active = currentProgress?.wrong_reason === reason
                    return (
                      <button
                        key={reason}
                        type="button"
                        onClick={() => handleSetWrongReason(reason)}
                        title={WRONG_REASON_META[reason].desc}
                        className={clsx(
                          'h-6 px-2 rounded-full text-[11px] font-semibold border transition-colors',
                          active
                            ? 'bg-primary-600 border-primary-600 text-white'
                            : 'bg-white border-gray-200 text-gray-600 hover:border-primary-500'
                        )}
                      >
                        {WRONG_REASON_META[reason].label}
                      </button>
                    )
                  })}
                </div>
              )}

              {!noteOpen ? (
                <button
                  type="button"
                  onClick={() => setNoteOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500 hover:text-primary-700"
                >
                  <PenLine size={12} aria-hidden="true" />
                  한줄 메모 추가
                </button>
              ) : (
                <div className="flex gap-1.5">
                  <input
                    id="exam4-note"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value.slice(0, 400))}
                    placeholder="핵심 조문·함정 한 줄 메모..."
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-btn border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={noteSaving}
                    onClick={handleSaveNote}
                    icon={noteSavedTick ? <Check size={13} /> : <Save size={13} />}
                    className="shrink-0 h-8 text-xs px-2.5"
                  >
                    {noteSavedTick ? '저장됨' : '저장'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 3. 하단 고정 엄지 액션 바 (스크롤 없이 확신도·채점·다음·미풀이 점프 즉시 조작) */}
      <div className="sticky bottom-[calc(58px+env(safe-area-inset-bottom))] md:bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 rounded-card border border-gray-200 bg-white/95 backdrop-blur px-2.5 py-2 shadow-card-hover">
        <div className="flex items-center justify-between gap-2">
          {/* 이전 */}
          <button
            type="button"
            disabled={index === 0}
            onClick={goPrev}
            aria-label="이전 문항"
            className="inline-flex items-center justify-center gap-1 h-9 px-2.5 rounded-btn border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
          >
            <ArrowLeft size={15} />
            <span className="hidden sm:inline">이전</span>
          </button>

          {/* 중앙: 학습 모드(채점 전)는 확신도 3버튼, CBT는 미풀이 점프, 채점 후에는 성적표/단축키 */}
          {!isGraded && !isMock ? (
            <div className="flex items-center gap-1">
              {(['sure', 'unsure', 'guess'] as ConfidenceLevel[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => handleChangeConfidence(lvl)}
                  title={CONFIDENCE_META[lvl].hint}
                  className={clsx(
                    'h-7 px-2 sm:px-2.5 rounded-full text-[11px] font-semibold border transition-colors shrink-0',
                    confidence === lvl
                      ? lvl === 'sure'
                        ? 'bg-status-success-light border-status-success/50 text-status-success-ink'
                        : lvl === 'unsure'
                          ? 'bg-accent-amber-light border-accent-amber/50 text-accent-amber-ink'
                          : 'bg-status-error-light border-status-error/50 text-status-error-ink'
                      : 'bg-white border-gray-200 text-gray-500 hover:bg-gray-50'
                  )}
                >
                  {CONFIDENCE_META[lvl].shortLabel}
                </button>
              ))}
            </div>
          ) : !isGraded && isMock ? (
            unansweredCount > 0 ? (
              <button
                type="button"
                onClick={jumpNextUnanswered}
                title="다음 미풀이 문항으로 바로 이동"
                className="inline-flex items-center gap-1 h-8 px-2.5 rounded-full border border-primary-500/40 bg-primary-50 text-xs font-semibold text-primary-700 hover:bg-primary-light shrink-0 tabular-nums"
              >
                <SkipForward size={12} aria-hidden="true" />
                미풀이 {unansweredCount}
              </button>
            ) : (
              <span className="text-xs font-semibold text-status-success-ink">전 문항 응답 완료</span>
            )
          ) : isMock ? (
            <button
              type="button"
              onClick={() => setFinished(true)}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border border-gray-200 bg-surface-soft text-xs font-semibold text-gray-700 hover:bg-gray-100"
            >
              <BarChart3 size={13} aria-hidden="true" />
              성적표
            </button>
          ) : (
            <span className="hidden sm:inline text-[11px] text-gray-400">
              Enter 다음 · 1~4 선택 · B 별표
            </span>
          )}

          {/* 우측 주 액션 버튼 */}
          {!isMock && !isGraded ? (
            <Button
              variant="primary"
              size="sm"
              disabled={!selectedChoice}
              loading={submitting}
              onClick={handleGradeSingle}
              className="h-9 px-3.5 text-xs shrink-0"
            >
              정답 확인
            </Button>
          ) : isMock && !mockSubmitted ? (
            <div className="flex items-center gap-1.5 shrink-0">
              {index < questions.length - 1 ? (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleSubmitMock}
                    className="inline-flex items-center gap-1 h-9 px-2.5 rounded-btn border border-gray-200 bg-white text-xs font-semibold text-gray-600 hover:text-primary-700 hover:border-primary-500"
                  >
                    <Send size={13} aria-hidden="true" />
                    <span>제출</span>
                  </button>
                  <Button variant="primary" size="sm" onClick={goNext} className="h-9 px-3.5 text-xs">
                    다음
                    <ArrowRight size={14} />
                  </Button>
                </>
              ) : (
                <Button
                  variant="primary"
                  size="sm"
                  loading={submitting}
                  onClick={handleSubmitMock}
                  icon={<Send size={13} />}
                  className="h-9 px-3.5 text-xs"
                >
                  제출 ({answeredCount}/{questions.length})
                </Button>
              )}
            </div>
          ) : index === questions.length - 1 ? (
            <Button variant="primary" size="sm" onClick={handleFinishStudy} className="h-9 px-3.5 text-xs shrink-0">
              결과 보기
            </Button>
          ) : (
            <Button
              variant={isGraded ? 'primary' : 'secondary'}
              size="sm"
              onClick={goNext}
              className="h-9 px-3.5 text-xs shrink-0"
            >
              다음
              <ArrowRight size={14} />
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
