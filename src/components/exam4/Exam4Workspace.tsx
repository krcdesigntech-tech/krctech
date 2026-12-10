'use client'

import { useCallback, useMemo, useState } from 'react'
import {
  AlertTriangle,
  Bookmark,
  BookOpen,
  Brain,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  HelpCircle,
  Layers,
  Play,
  RotateCcw,
  Search,
  Shuffle,
  Sparkles,
  Target,
  Trash2,
  Trophy,
  X,
} from 'lucide-react'
import { clsx } from 'clsx'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Exam4QuizRunner } from './Exam4QuizRunner'
import {
  buildInterleavedDeck,
  buildMockExamDeck,
  buildSmartReviewQueue,
  computeStudyActivity,
  isLeechQuestion,
  isReviewDue,
  shuffleWith,
} from '@/lib/exam4/scheduler'
import {
  EXAM4_SUBJECTS,
  WRONG_REASON_META,
  type Exam4Progress,
  type Exam4Question,
  type Exam4Session,
  type ExamYear,
  type StudyMode,
} from '@/lib/exam4/types'

interface Props {
  initialYear: ExamYear
  initialQuestions: Exam4Question[]
  initialProgress: Exam4Progress[]
  initialSessions: Exam4Session[]
}

interface ActiveQuiz {
  key: number
  title: string
  subtitle?: string
  mode: StudyMode
  subjectId: string | null
  questions: Exam4Question[]
  mockDurationSec?: number
}

const MODE_LABELS: Record<StudyMode, string> = {
  smart_review: '스마트 복습',
  subject: '과목 집중',
  wrong: '오답 정복',
  bookmark: '별표·메모',
  interleaved: '교차 학습',
  mock: '실전 모의고사',
}

export function Exam4Workspace({
  initialYear,
  initialQuestions,
  initialProgress,
  initialSessions,
}: Props) {
  const [year, setYear] = useState<ExamYear>(initialYear)
  const [loadingYear, setLoadingYear] = useState(false)
  const [questionsByYear, setQuestionsByYear] = useState<Partial<Record<ExamYear, Exam4Question[]>>>({
    [initialYear]: initialQuestions,
  })
  const [progressByYear, setProgressByYear] = useState<Partial<Record<ExamYear, Map<string, Exam4Progress>>>>(() => ({
    [initialYear]: new Map(initialProgress.map((p) => [p.question_id, p])),
  }))
  const [sessions, setSessions] = useState<Exam4Session[]>(initialSessions)

  const [activeQuiz, setActiveQuiz] = useState<ActiveQuiz | null>(null)
  const [selectedSubject, setSelectedSubject] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [resetting, setResetting] = useState(false)

  const questions = useMemo(() => questionsByYear[year] ?? [], [questionsByYear, year])
  const progressMap = useMemo(() => progressByYear[year] ?? new Map<string, Exam4Progress>(), [progressByYear, year])

  const handleSwitchYear = useCallback(
    async (target: ExamYear) => {
      if (target === year) return
      setYear(target)
      setSelectedSubject(null)
      if (questionsByYear[target]) return
      setLoadingYear(true)
      try {
        const res = await fetch(`/api/exam4/data?year=${target}`)
        if (res.ok) {
          const data = (await res.json()) as {
            questions: Exam4Question[]
            progress: Exam4Progress[]
            sessions: Exam4Session[]
          }
          setQuestionsByYear((prev) => ({ ...prev, [target]: data.questions }))
          setProgressByYear((prev) => ({
            ...prev,
            [target]: new Map(data.progress.map((p) => [p.question_id, p])),
          }))
          setSessions(data.sessions)
        }
      } finally {
        setLoadingYear(false)
      }
    },
    [year, questionsByYear]
  )

  const handleProgressUpdated = useCallback((updated: Exam4Progress) => {
    const y = (updated.exam_year === 2025 ? 2025 : 2026) as ExamYear
    setProgressByYear((prev) => {
      const nextMap = new Map(prev[y] ?? [])
      nextMap.set(updated.question_id, updated)
      return { ...prev, [y]: nextMap }
    })
  }, [])

  const handleSessionSaved = useCallback((session: Exam4Session) => {
    setSessions((prev) => [session, ...prev].slice(0, 60))
  }, [])

  // 전체 통계 & 과목별 통계 계산
  const stats = useMemo(() => {
    const nowMs = Date.now()
    let solved = 0
    let mastered = 0
    let totalAttempts = 0
    let totalCorrect = 0
    let dueCount = 0
    let wrongNowCount = 0
    let overconfidentCount = 0
    let leechCount = 0
    let guessCorrectCount = 0
    let bookmarkedCount = 0
    let memoCount = 0
    const reasonCounts: Record<string, number> = {}

    const subjectStats = new Map<
      string,
      {
        id: string
        name: string
        shortName: string
        total: number
        solved: number
        mastered: number
        due: number
        wrongNow: number
        attempts: number
        correct: number
      }
    >()

    for (const s of EXAM4_SUBJECTS) {
      subjectStats.set(s.id, {
        id: s.id,
        name: s.name,
        shortName: s.shortName,
        total: 0,
        solved: 0,
        mastered: 0,
        due: 0,
        wrongNow: 0,
        attempts: 0,
        correct: 0,
      })
    }

    for (const q of questions) {
      const sRow = subjectStats.get(q.subject_id)
      if (sRow) sRow.total++

      const p = progressMap.get(q.id)
      if (!p) continue
      if (p.bookmarked) bookmarkedCount++
      if (p.note && p.note.trim()) memoCount++
      if (p.wrong_reason) reasonCounts[p.wrong_reason] = (reasonCounts[p.wrong_reason] ?? 0) + 1

      if (p.attempts > 0) {
        solved++
        totalAttempts += p.attempts
        totalCorrect += p.correct_count
        if (p.box >= 4) mastered++
        const due = isReviewDue(p, nowMs)
        if (due) dueCount++
        if (p.last_correct === false || p.box === 0) wrongNowCount++
        if (p.overconfident_wrong) overconfidentCount++
        if (isLeechQuestion(p)) leechCount++
        if (p.last_correct === true && p.last_confidence === 'guess') guessCorrectCount++

        if (sRow) {
          sRow.solved++
          sRow.attempts += p.attempts
          sRow.correct += p.correct_count
          if (p.box >= 4) sRow.mastered++
          if (due) sRow.due++
          if (p.last_correct === false || p.box === 0) sRow.wrongNow++
        }
      }
    }

    const subjectsArr = Array.from(subjectStats.values())
    // 풀이한 과목 중 정답률이 가장 낮고 80% 미만인 과목을 취약 과목으로 표시
    const weakest = subjectsArr
      .filter((s) => s.attempts >= 5 && s.correct / s.attempts < 0.8)
      .sort((a, b) => a.correct / a.attempts - b.correct / b.attempts)[0]

    const activityTimestamps = [
      ...sessions.map((s) => s.completed_at),
      ...Array.from(progressMap.values())
        .filter((p) => p.attempts > 0)
        .map((p) => p.last_answered_at),
    ]
    const activity = computeStudyActivity(activityTimestamps, new Date(), 14)

    return {
      total: questions.length,
      solved,
      mastered,
      accuracy: totalAttempts > 0 ? Math.round((totalCorrect / totalAttempts) * 100) : null,
      dueCount,
      wrongNowCount,
      overconfidentCount,
      leechCount,
      guessCorrectCount,
      bookmarkedCount,
      memoCount,
      reasonCounts,
      subjects: subjectsArr,
      weakestSubjectId: weakest?.id ?? null,
      activity,
    }
  }, [questions, progressMap, sessions])

  // 빠른 키워드 검색 결과
  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (q.length < 2) return []
    return questions
      .filter((item) => {
        const hay = `${item.subject_name} ${item.question} ${item.choice_a} ${item.choice_b} ${item.choice_c} ${item.choice_d} ${item.explanation}`.toLowerCase()
        return hay.includes(q)
      })
      .slice(0, 40)
  }, [questions, searchQuery])

  // 학습 시작 헬퍼
  const startQuiz = useCallback(
    (opts: Omit<ActiveQuiz, 'key'>) => {
      if (opts.questions.length === 0) return
      setActiveQuiz({ ...opts, key: Date.now() })
      window.scrollTo({ top: 0, behavior: 'smooth' })
    },
    []
  )

  const handleStartSmartReview = useCallback(
    (limit = 20) => {
      const deck = buildSmartReviewQueue(questions, progressMap, limit)
      startQuiz({
        title: `${year}년 오늘의 스마트 복습`,
        subtitle: '과신 오답 → 취약 문항 → 망각 시점 복습 → 신규 교차 출제',
        mode: 'smart_review',
        subjectId: null,
        questions: deck,
      })
    },
    [questions, progressMap, year, startQuiz]
  )

  const handleStartInterleaved = useCallback(
    (limit = 24) => {
      const deck = buildInterleavedDeck(questions, progressMap, limit)
      startQuiz({
        title: `${year}년 전 과목 교차 학습`,
        subtitle: '8개 과목을 번갈아 출제해 유사 법령·규정 구별력을 높입니다',
        mode: 'interleaved',
        subjectId: null,
        questions: deck,
      })
    },
    [questions, progressMap, year, startQuiz]
  )

  const handleStartMock = useCallback(
    (count: 20 | 40) => {
      const deck = buildMockExamDeck(questions, count)
      startQuiz({
        title: `${year}년 실전 모의고사 (${count}문항)`,
        subtitle: `제한 시간 ${count}분 · 과목별 문항 비율 반영 · 제출 후 과목별 성적표 제공`,
        mode: 'mock',
        subjectId: null,
        questions: deck,
        mockDurationSec: count * 60,
      })
    },
    [questions, year, startQuiz]
  )

  const handleStartWrongBank = useCallback(
    (filter: 'all' | 'overconfident' | 'leech' | 'guess') => {
      const filtered = questions.filter((q) => {
        const p = progressMap.get(q.id)
        if (!p || p.attempts === 0) return false
        if (filter === 'overconfident') return p.overconfident_wrong
        if (filter === 'leech') return isLeechQuestion(p)
        if (filter === 'guess') return p.last_correct === true && p.last_confidence === 'guess'
        return p.last_correct === false || p.box === 0 || p.wrong_count > 0
      })
      const titles = {
        all: `${year}년 오답노트 집중 정복`,
        overconfident: `${year}년 과신 오답 집중 교정`,
        leech: `${year}년 취약 문항(2회+ 오답) 집중 정복`,
        guess: `${year}년 찍어서 맞힌 문항 재확인`,
      }
      startQuiz({
        title: titles[filter],
        subtitle: `총 ${filtered.length}문항 · 오답 원인을 점검하며 개념을 확정하세요`,
        mode: 'wrong',
        subjectId: null,
        questions: filtered,
      })
    },
    [questions, progressMap, year, startQuiz]
  )

  const handleStartBookmarks = useCallback(() => {
    const filtered = questions.filter((q) => {
      const p = progressMap.get(q.id)
      return !!p && (p.bookmarked || (p.note && p.note.trim().length > 0))
    })
    startQuiz({
      title: `${year}년 별표 · 내 메모 모음`,
      subtitle: `별표하거나 한줄 메모를 남긴 ${filtered.length}문항`,
      mode: 'bookmark',
      subjectId: null,
      questions: filtered,
    })
  }, [questions, progressMap, year, startQuiz])

  const handleStartSubject = useCallback(
    (subjectId: string, strategy: 'unseen_first' | 'sequential' | 'random20' | 'wrong_only') => {
      const subj = EXAM4_SUBJECTS.find((s) => s.id === subjectId)
      const list = questions.filter((q) => q.subject_id === subjectId)
      let deck: Exam4Question[] = list
      let subLabel = '전체 순차 풀이'

      if (strategy === 'unseen_first') {
        const dueOrWrong = list.filter((q) => {
          const p = progressMap.get(q.id)
          return p && p.attempts > 0 && (p.last_correct === false || isReviewDue(p))
        })
        const unseen = list.filter((q) => {
          const p = progressMap.get(q.id)
          return !p || p.attempts === 0
        })
        const rest = list.filter((q) => !dueOrWrong.includes(q) && !unseen.includes(q))
        deck = [...dueOrWrong, ...unseen, ...rest]
        subLabel = '복습·미풀이 우선 순서'
      } else if (strategy === 'random20') {
        deck = shuffleWith(list).slice(0, 20)
        subLabel = `랜덤 ${deck.length}문항 집중`
      } else if (strategy === 'wrong_only') {
        deck = list.filter((q) => {
          const p = progressMap.get(q.id)
          return p && (p.last_correct === false || p.wrong_count > 0)
        })
        subLabel = '오답 이력 문항만 재도전'
      }

      startQuiz({
        title: `${year}년 ${subj?.name ?? subjectId}`,
        subtitle: subLabel,
        mode: 'subject',
        subjectId,
        questions: deck,
      })
    },
    [questions, progressMap, year, startQuiz]
  )

  const handleResetSubject = useCallback(
    async (subjectId: string, subjectName: string) => {
      if (!window.confirm(`${year}년 '${subjectName}' 과목의 내 학습 기록을 초기화할까요?`)) return
      setResetting(true)
      try {
        const res = await fetch(`/api/exam4/progress?year=${year}&subject=${subjectId}`, {
          method: 'DELETE',
        })
        if (res.ok) {
          setProgressByYear((prev) => {
            const nextMap = new Map(prev[year] ?? [])
            for (const [k, v] of Array.from(nextMap.entries())) {
              if (v.subject_id === subjectId) nextMap.delete(k)
            }
            return { ...prev, [year]: nextMap }
          })
        }
      } finally {
        setResetting(false)
      }
    },
    [year]
  )

  // ── 활성 문제풀이 화면 ──
  if (activeQuiz) {
    return (
      <Exam4QuizRunner
        key={activeQuiz.key}
        title={activeQuiz.title}
        subtitle={activeQuiz.subtitle}
        mode={activeQuiz.mode}
        year={year}
        subjectId={activeQuiz.subjectId}
        questions={activeQuiz.questions}
        progressMap={progressMap}
        mockDurationSec={activeQuiz.mockDurationSec}
        onProgressUpdated={handleProgressUpdated}
        onSessionSaved={handleSessionSaved}
        onRetryWrong={(wrongQs) =>
          startQuiz({
            title: `${activeQuiz.title} — 오답 재도전`,
            subtitle: `방금 틀린 ${wrongQs.length}문항을 즉시 인출 복습합니다`,
            mode: 'wrong',
            subjectId: activeQuiz.subjectId,
            questions: wrongQs,
          })
        }
        onExit={() => setActiveQuiz(null)}
      />
    )
  }

  const selectedSubjectStat = selectedSubject
    ? stats.subjects.find((s) => s.id === selectedSubject) ?? null
    : null
  const solvedPct = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0
  const masteredPct = stats.total > 0 ? Math.round((stats.mastered / stats.total) * 100) : 0
  const recentMockSessions = sessions.filter((s) => s.mode === 'mock').slice(0, 5)

  return (
    <div className="max-w-[1060px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-6">
      {/* 상단 연도 전환 + 빠른 검색 + 독학 가이드 */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 rounded-btn bg-surface-card border border-gray-200 self-start">
          {([2026, 2025] as ExamYear[]).map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => void handleSwitchYear(y)}
              className={clsx(
                'h-8 px-3.5 rounded-[6px] text-sm font-semibold transition-colors',
                year === y
                  ? 'bg-white text-primary-700 shadow-card'
                  : 'text-gray-600 hover:text-gray-900'
              )}
            >
              {y}년 {y === 2026 ? '(최신)' : ''}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 sm:max-w-[420px]">
          <div className="relative flex-1">
            <Search
              size={15}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="조문·키워드 검색 (예: 이사회, 강등, 경미한 사항)"
              className="w-full h-9 pl-9 pr-8 rounded-btn border border-gray-200 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
              >
                <X size={14} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className={clsx(
              'inline-flex items-center gap-1 h-9 px-3 rounded-btn border text-xs font-semibold shrink-0 transition-colors',
              showGuide
                ? 'bg-primary-light border-primary-500/40 text-primary-700'
                : 'bg-white border-gray-200 text-gray-700 hover:bg-gray-50'
            )}
          >
            <HelpCircle size={14} aria-hidden="true" />
            학습법
          </button>
        </div>
      </div>

      {/* 독학 학습법 안내 (접이식) */}
      {showGuide && (
        <Card padding="md" className="bg-primary-50/60 border-primary-500/25 space-y-2.5">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold text-primary-700 flex items-center gap-1.5">
              <Brain size={16} aria-hidden="true" />
              4급 승진시험 고효율 독학 루틴 (인지과학 기반)
            </p>
            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="text-xs text-gray-500 hover:text-gray-800"
            >
              닫기
            </button>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs text-gray-700 leading-relaxed">
            <div className="rounded-btn bg-white border border-gray-200 p-3">
              <p className="font-bold text-gray-900 mb-1">1. 간격 반복 (1·3·7·14·30일)</p>
              <p>맞힌 문항은 망각 시점에 맞춰 자동 재출제되고, 틀린 문항은 즉시 0단계 복습 큐로 돌아옵니다.</p>
            </div>
            <div className="rounded-btn bg-white border border-gray-200 p-3">
              <p className="font-bold text-gray-900 mb-1">2. 메타인지 확신도 체크</p>
              <p>찍어서 맞힌 문항은 내일 재확인하고, 확신했는데 틀린 &lsquo;과신 오답&rsquo;은 최우선 교정 대상으로 표시합니다.</p>
            </div>
            <div className="rounded-btn bg-white border border-gray-200 p-3">
              <p className="font-bold text-gray-900 mb-1">3. 오답 원인 + 한줄 메모</p>
              <p>단순 재풀이 대신 왜 틀렸는지(개념·함정·수치·실수)를 1탭 기록하고 핵심 조문을 한 줄로 남기세요.</p>
            </div>
            <div className="rounded-btn bg-white border border-gray-200 p-3">
              <p className="font-bold text-gray-900 mb-1">4. 교차 학습 + 실전 CBT</p>
              <p>과목 1회독 후에는 8과목 교차 학습으로 유사 규정을 구별하고, 40분 모의고사로 실전 감각을 다지세요.</p>
            </div>
          </div>
        </Card>
      )}

      {/* 키워드 검색 결과 */}
      {searchQuery.trim().length >= 2 && (
        <Card padding="md" className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-bold text-gray-900">
              &ldquo;{searchQuery.trim()}&rdquo; 검색 결과 ({searchResults.length}건)
            </p>
            {searchResults.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  startQuiz({
                    title: `검색 학습: "${searchQuery.trim()}"`,
                    subtitle: `${year}년 검색 결과 ${searchResults.length}문항`,
                    mode: 'subject',
                    subjectId: null,
                    questions: searchResults,
                  })
                }
                icon={<Play size={14} />}
              >
                검색 결과 바로 풀기
              </Button>
            )}
          </div>
          {searchResults.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">일치하는 문항이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-gray-100 max-h-72 overflow-y-auto">
              {searchResults.map((q) => (
                <li key={q.id} className="py-2.5 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      startQuiz({
                        title: `${year}년 ${q.subject_name} #${q.question_num}`,
                        mode: 'subject',
                        subjectId: q.subject_id,
                        questions: [q],
                      })
                    }
                    className="text-left flex-1 min-w-0 hover:text-primary-700"
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <Badge variant="primary">{q.subject_name}</Badge>
                      <span className="text-xs text-gray-500">#{q.question_num}</span>
                    </div>
                    <p className="text-sm text-gray-800 line-clamp-2">{q.question}</p>
                  </button>
                  <ChevronRight size={16} className="text-gray-400 shrink-0 mt-1" />
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {loadingYear ? (
        <Card padding="lg" className="text-center text-sm text-gray-500">
          {year}년 사전공개문제를 불러오는 중...
        </Card>
      ) : (
        <>
          {/* Hero: 오늘의 스마트 복습 & 핵심 학습 모드 */}
          <Card padding="lg" className="border-primary-500/25 bg-gradient-to-br from-white via-white to-primary-50/70">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-2 max-w-[600px]">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="primary" size="md">
                    <Sparkles size={13} aria-hidden="true" />
                    {year}년 사전공개문제 {stats.total}문항
                  </Badge>
                  {stats.dueCount > 0 && (
                    <Badge variant="amber" size="md">
                      오늘 복습 예정 {stats.dueCount}건
                    </Badge>
                  )}
                  {stats.overconfidentCount > 0 && (
                    <Badge variant="error" size="md">
                      <AlertTriangle size={12} aria-hidden="true" />
                      과신 오답 {stats.overconfidentCount}건
                    </Badge>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-gray-900 tracking-tight">
                  {stats.dueCount > 0
                    ? `오늘 복습할 ${stats.dueCount}문항이 기다리고 있습니다`
                    : stats.solved === 0
                      ? '계정별 맞춤 4급 승진시험 셀프 학습을 시작하세요'
                      : '오늘 복습을 마쳤습니다! 새 문항으로 진도를 넓혀보세요'}
                </h2>
                <p className="text-sm text-gray-600 leading-relaxed">
                  과신 오답과 취약 문항을 먼저 꺼내고, 망각 시점에 맞춰 자동 재출제합니다. 모든 풀이·오답 원인·메모는
                  내 계정에 안전하게 저장됩니다.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row lg:flex-col gap-2 shrink-0 lg:min-w-[230px]">
                <Button
                  variant="primary"
                  size="lg"
                  onClick={() => handleStartSmartReview(20)}
                  icon={<Play size={17} />}
                  className="w-full"
                >
                  오늘의 스마트 복습 (20문항)
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleStartInterleaved(24)}
                    icon={<Shuffle size={14} />}
                    className="w-full h-9 text-xs"
                  >
                    8과목 교차
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleStartMock(40)}
                    icon={<Clock size={14} />}
                    className="w-full h-9 text-xs"
                  >
                    실전 40분
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          {/* 계정별 4대 학습 지표 + 최근 14일 활동 바 */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Card padding="md" className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>전체 풀이 진도</span>
                <BookOpen size={14} className="text-primary-600" aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-gray-900 tabular-nums">
                {stats.solved}
                <span className="text-sm font-normal text-gray-500"> / {stats.total}</span>
              </p>
              <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full rounded-full bg-primary-600" style={{ width: `${solvedPct}%` }} />
              </div>
              <p className="text-[11px] text-gray-500">{solvedPct}% 학습 완료</p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>장기 숙달 (4~5단계)</span>
                <Trophy size={14} className="text-status-success-ink" aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-gray-900 tabular-nums">
                {stats.mastered}
                <span className="text-sm font-normal text-gray-500">문항</span>
              </p>
              <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                <div className="h-full rounded-full bg-status-success" style={{ width: `${masteredPct}%` }} />
              </div>
              <p className="text-[11px] text-gray-500">전체 대비 {masteredPct}% 숙달</p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>누적 정답률</span>
                <Target size={14} className="text-accent-teal-ink" aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-gray-900 tabular-nums">
                {stats.accuracy !== null ? `${stats.accuracy}%` : '-'}
              </p>
              <p className="text-[11px] text-gray-500">
                {stats.leechCount > 0 ? `취약(2회+ 오답) ${stats.leechCount}건` : '취약 문항 없음'}
              </p>
            </Card>

            <Card padding="md" className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>연속 학습</span>
                <Flame size={14} className="text-accent-amber-ink" aria-hidden="true" />
              </div>
              <p className="text-xl font-bold text-gray-900 tabular-nums">
                {stats.activity.streakDays}
                <span className="text-sm font-normal text-gray-500">일</span>
              </p>
              {/* 최근 14일 미니 잔디 */}
              <div className="flex items-end gap-0.5 h-5 pt-0.5" aria-label="최근 14일 학습 활동">
                {stats.activity.daily.map((d) => (
                  <span
                    key={d.date}
                    title={`${d.date}: ${d.count}건`}
                    className={clsx(
                      'flex-1 rounded-[2px] transition-colors',
                      d.count === 0
                        ? 'h-1.5 bg-gray-200'
                        : d.count < 5
                          ? 'h-3 bg-primary-500/50'
                          : 'h-5 bg-primary-600'
                    )}
                  />
                ))}
              </div>
            </Card>
          </div>

          {/* 집중 복습 · 오답노트 · 모의고사 퀵 카드 */}
          <div className="grid md:grid-cols-3 gap-3">
            <Card padding="md" className="flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <RotateCcw size={15} className="text-status-error-ink" aria-hidden="true" />
                    오답노트 집중 정복
                  </h3>
                  <Badge variant={stats.wrongNowCount > 0 ? 'error' : 'default'}>
                    {stats.wrongNowCount}건
                  </Badge>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  틀린 문제, 과신 오답, 찍어서 맞힌 문제를 골라 집중 교정합니다.
                </p>
                {Object.keys(stats.reasonCounts).length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-2">
                    {Object.entries(stats.reasonCounts).map(([k, v]) => (
                      <span
                        key={k}
                        className="text-[11px] px-2 py-0.5 rounded-full bg-surface-soft text-gray-600"
                      >
                        {WRONG_REASON_META[k as keyof typeof WRONG_REASON_META]?.label ?? k} {v}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stats.wrongNowCount === 0}
                  onClick={() => handleStartWrongBank('all')}
                  className="text-xs h-8"
                >
                  전체 오답
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stats.overconfidentCount === 0}
                  onClick={() => handleStartWrongBank('overconfident')}
                  className="text-xs h-8"
                >
                  과신 오답 ({stats.overconfidentCount})
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={stats.guessCorrectCount === 0}
                  onClick={() => handleStartWrongBank('guess')}
                  className="text-xs h-8"
                >
                  찍은 문제 ({stats.guessCorrectCount})
                </Button>
              </div>
            </Card>

            <Card padding="md" className="flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <Bookmark size={15} className="text-accent-amber-ink" aria-hidden="true" />
                    별표 · 내 메모 회독
                  </h3>
                  <Badge variant={stats.bookmarkedCount + stats.memoCount > 0 ? 'amber' : 'default'}>
                    별표 {stats.bookmarkedCount} · 메모 {stats.memoCount}
                  </Badge>
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  시험 직전 빠르게 훑어볼 별표 문항과 내가 남긴 한줄 정리 메모만 모아 봅니다.
                </p>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={stats.bookmarkedCount === 0 && stats.memoCount === 0}
                onClick={handleStartBookmarks}
                className="w-full h-8 text-xs"
              >
                별표·메모 문항 회독 시작
              </Button>
            </Card>

            <Card padding="md" className="flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                    <Clock size={15} className="text-primary-700" aria-hidden="true" />
                    실전 모의고사 (CBT)
                  </h3>
                  {recentMockSessions[0] && (
                    <Badge variant="primary">
                      최근 {Math.round((recentMockSessions[0].correct_count / Math.max(1, recentMockSessions[0].total_count)) * 100)}점
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-gray-600 leading-relaxed">
                  8과목 문항 비율대로 제한 시간 안에 풀고 과목별 성적표로 실력을 점검합니다.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Button variant="secondary" size="sm" onClick={() => handleStartMock(20)} className="h-8 text-xs">
                  미니 20문항
                </Button>
                <Button variant="primary" size="sm" onClick={() => handleStartMock(40)} className="h-8 text-xs">
                  실전 40문항
                </Button>
              </div>
            </Card>
          </div>

          {/* 8개 과목별 마스터리 그리드 */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-gray-900 flex items-center gap-1.5">
                  <Layers size={17} className="text-primary-700" aria-hidden="true" />
                  {year}년 과목별 집중 학습 (8과목)
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  과목을 눌러 미풀이 우선·순차·랜덤·오답 집중 모드로 바로 시작할 수 있습니다.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {stats.subjects.map((s) => {
                const pct = s.total > 0 ? Math.round((s.solved / s.total) * 100) : 0
                const acc = s.attempts > 0 ? Math.round((s.correct / s.attempts) * 100) : null
                const isSelected = selectedSubject === s.id
                const isWeak = stats.weakestSubjectId === s.id

                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedSubject((cur) => (cur === s.id ? null : s.id))}
                    className={clsx(
                      'text-left rounded-card border p-4 transition-all bg-white shadow-card hover:shadow-card-hover',
                      isSelected
                        ? 'border-primary-600 ring-2 ring-primary-600/20'
                        : 'border-gray-200 hover:border-primary-500/60'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-bold text-gray-900 text-[15px] leading-snug">{s.name}</p>
                      <Badge variant="default">{s.total}문항</Badge>
                    </div>

                    <div className="mt-2.5 flex items-center gap-1.5 flex-wrap min-h-[22px]">
                      {isWeak && <Badge variant="error">집중 보완 추천</Badge>}
                      {s.due > 0 && <Badge variant="amber">복습 {s.due}</Badge>}
                      {s.solved === s.total && s.total > 0 && (
                        <Badge variant="success">
                          <CheckCircle2 size={11} /> 1회독 완료
                        </Badge>
                      )}
                    </div>

                    <div className="mt-3 space-y-1">
                      <div className="flex items-center justify-between text-xs text-gray-600 tabular-nums">
                        <span>진도 {s.solved}/{s.total} ({pct}%)</span>
                        <span>{acc !== null ? `정답 ${acc}%` : '미학습'}</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className={clsx(
                            'h-full rounded-full transition-all',
                            pct === 100 ? 'bg-status-success' : 'bg-primary-600'
                          )}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            {/* 선택한 과목의 세부 시작 옵션 패널 */}
            {selectedSubjectStat && (
              <Card padding="md" className="bg-surface-soft border-primary-500/30">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="font-bold text-gray-900">{selectedSubjectStat.name}</h4>
                      <span className="text-xs text-gray-600">
                        총 {selectedSubjectStat.total}문항 · 풀이 {selectedSubjectStat.solved}문항 · 숙달{' '}
                        {selectedSubjectStat.mastered}문항
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 mt-0.5">원하는 학습 방식을 선택해 바로 시작하세요.</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => handleStartSubject(selectedSubjectStat.id, 'unseen_first')}
                      icon={<Play size={14} />}
                    >
                      복습·미풀이 우선
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleStartSubject(selectedSubjectStat.id, 'sequential')}
                    >
                      1번부터 순차
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleStartSubject(selectedSubjectStat.id, 'random20')}
                      icon={<Shuffle size={14} />}
                    >
                      랜덤 20문항
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={selectedSubjectStat.wrongNow === 0}
                      onClick={() => handleStartSubject(selectedSubjectStat.id, 'wrong_only')}
                    >
                      오답만 ({selectedSubjectStat.wrongNow})
                    </Button>
                    {selectedSubjectStat.solved > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={resetting}
                        onClick={() => void handleResetSubject(selectedSubjectStat.id, selectedSubjectStat.name)}
                        icon={<Trash2 size={13} />}
                        className="text-gray-500 hover:text-status-error-ink"
                      >
                        초기화
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            )}
          </section>

          {/* 최근 학습 · 모의고사 기록 */}
          {sessions.length > 0 && (
            <section className="space-y-2.5">
              <h3 className="text-sm font-bold text-gray-800">최근 학습 · 모의고사 기록</h3>
              <Card padding="none">
                <ul className="divide-y divide-gray-100">
                  {sessions.slice(0, 6).map((s) => {
                    const pct = s.total_count > 0 ? Math.round((s.correct_count / s.total_count) * 100) : 0
                    const subjName = s.subject_id
                      ? EXAM4_SUBJECTS.find((x) => x.id === s.subject_id)?.name ?? s.subject_id
                      : '전 과목'
                    return (
                      <li key={s.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant={s.mode === 'mock' ? 'primary' : 'default'}>
                            {MODE_LABELS[s.mode] ?? s.mode}
                          </Badge>
                          <span className="font-medium text-gray-900 truncate">
                            {s.exam_year} · {subjName}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
                          <span
                            className={clsx(
                              'font-bold',
                              pct >= 80
                                ? 'text-status-success-ink'
                                : pct >= 60
                                  ? 'text-primary-700'
                                  : 'text-status-error-ink'
                            )}
                          >
                            {s.correct_count}/{s.total_count} ({pct}점)
                          </span>
                          <span className="text-gray-400">
                            {new Date(s.completed_at).toLocaleDateString('ko-KR', {
                              month: 'numeric',
                              day: 'numeric',
                            })}
                          </span>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </Card>
            </section>
          )}
        </>
      )}
    </div>
  )
}
