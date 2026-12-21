'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  Bookmark,
  Brain,
  Briefcase,
  Building2,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  HelpCircle,
  History,
  Landmark,
  Layers,
  ListOrdered,
  Network,
  Play,
  RotateCcw,
  Search,
  ShieldCheck,
  Shuffle,
  Sparkles,
  Sprout,
  Target,
  Trash2,
  Trophy,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { clsx } from 'clsx'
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
  mock: '실전 CBT',
}

const SUBJECT_ICONS: Record<string, LucideIcon> = {
  nongchon: Landmark,
  gongun: Building2,
  gongsa: Sprout,
  jikje: Network,
  chwip: Briefcase,
  insa: Users,
  haengdong: ShieldCheck,
  hoegye: Calculator,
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
  const [expandedSubject, setExpandedSubject] = useState<string | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [showAllSessions, setShowAllSessions] = useState(false)
  const [resetting, setResetting] = useState(false)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const questions = useMemo(() => questionsByYear[year] ?? [], [questionsByYear, year])
  const progressMap = useMemo(() => progressByYear[year] ?? new Map<string, Exam4Progress>(), [progressByYear, year])

  const handleSwitchYear = useCallback(
    async (target: ExamYear) => {
      if (target === year) return
      setYear(target)
      setExpandedSubject(null)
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
  const startQuiz = useCallback((opts: Omit<ActiveQuiz, 'key'>) => {
    if (opts.questions.length === 0) return
    setActiveQuiz({ ...opts, key: Date.now() })
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleStartSmartReview = useCallback(
    (limit = 20) => {
      const deck = buildSmartReviewQueue(questions, progressMap, limit)
      startQuiz({
        title: `${year} 스마트 복습`,
        subtitle: '과신 오답 → 취약·복습 예정 → 신규 교차 출제',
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
        title: `${year} 8과목 교차 학습`,
        subtitle: '유사 법령·규정을 섞어 구별력 강화',
        mode: 'interleaved',
        subjectId: null,
        questions: deck,
      })
    },
    [questions, progressMap, year, startQuiz]
  )

  const handleStartMock = useCallback(
    (count: 20 | 50) => {
      const deck = buildMockExamDeck(questions, count)
      startQuiz({
        title: `${year} 실전 CBT (${count}문항)`,
        subtitle: `제한 ${count}분 · 과목별 비율 반영`,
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
        all: `${year} 오답노트`,
        overconfident: `${year} 과신 오답 교정`,
        leech: `${year} 취약 문항 정복`,
        guess: `${year} 찍은 문항 재확인`,
      }
      startQuiz({
        title: titles[filter],
        subtitle: `${filtered.length}문항 집중 교정`,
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
      title: `${year} 별표 · 내 메모`,
      subtitle: `${filtered.length}문항 회독`,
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
      let subLabel = '순차 풀이'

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
        subLabel = '복습·미풀이 우선'
      } else if (strategy === 'random20') {
        deck = shuffleWith(list).slice(0, 20)
        subLabel = `랜덤 ${deck.length}문항`
      } else if (strategy === 'wrong_only') {
        deck = list.filter((q) => {
          const p = progressMap.get(q.id)
          return p && (p.last_correct === false || p.wrong_count > 0)
        })
        subLabel = '오답만 재도전'
      }

      startQuiz({
        title: `${year} ${subj?.name ?? subjectId}`,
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
      if (!window.confirm(`${year}년 '${subjectName}' 과목의 학습 기록을 초기화할까요?`)) return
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
            title: `${activeQuiz.title} · 오답 재도전`,
            subtitle: `${wrongQs.length}문항 즉시 복습`,
            mode: 'wrong',
            subjectId: activeQuiz.subjectId,
            questions: wrongQs,
          })
        }
        onExit={() => setActiveQuiz(null)}
      />
    )
  }

  const solvedPct = stats.total > 0 ? Math.round((stats.solved / stats.total) * 100) : 0
  const recentMockSession = sessions.find((s) => s.mode === 'mock')
  const bookmarkTotal = stats.bookmarkedCount + stats.memoCount
  const visibleSessions = showAllSessions ? sessions.slice(0, 10) : sessions.slice(0, 3)

  return (
    <div className="max-w-[1080px] mx-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3">
      {/* 1. 상단 1줄 컨트롤 바: 연도 + 검색 + 학습법 */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-btn bg-white border border-gray-200 shrink-0">
          {([2026, 2025] as ExamYear[]).map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => void handleSwitchYear(y)}
              className={clsx(
                'h-7 px-2.5 rounded-[6px] text-xs font-bold transition-colors',
                year === y
                  ? 'bg-primary-600 text-white shadow-sm'
                  : 'text-gray-600 hover:text-gray-900'
              )}
            >
              {y}년
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 flex-1 justify-end">
          {/* 데스크톱 인라인 검색 */}
          <div className="hidden sm:block relative flex-1 max-w-[300px]">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
              aria-hidden="true"
            />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="조문·키워드 검색..."
              className="w-full h-8 pl-8 pr-7 rounded-btn border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="검색어 지우기"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* 모바일 검색 토글 아이콘 */}
          <button
            type="button"
            onClick={() => {
              setSearchOpen((v) => {
                const next = !v
                if (next) setTimeout(() => searchInputRef.current?.focus(), 40)
                else setSearchQuery('')
                return next
              })
            }}
            aria-label="키워드 검색"
            className={clsx(
              'sm:hidden inline-flex items-center justify-center w-8 h-8 rounded-btn border transition-colors',
              searchOpen || searchQuery
                ? 'bg-primary-light border-primary-500/40 text-primary-700'
                : 'bg-white border-gray-200 text-gray-600'
            )}
          >
            <Search size={15} />
          </button>

          {/* 학습법 아이콘 토글 */}
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            aria-label="독학 학습법 안내"
            className={clsx(
              'inline-flex items-center gap-1 h-8 px-2.5 rounded-btn border text-xs font-semibold shrink-0 transition-colors',
              showGuide
                ? 'bg-primary-light border-primary-500/40 text-primary-700'
                : 'bg-white border-gray-200 text-gray-600 hover:text-gray-900'
            )}
          >
            <HelpCircle size={14} aria-hidden="true" />
            <span className="hidden min-[380px]:inline">학습법</span>
          </button>
        </div>
      </div>

      {/* 모바일 검색 입력 펼침 */}
      {searchOpen && (
        <div className="sm:hidden relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none"
            aria-hidden="true"
          />
          <input
            ref={searchInputRef}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="조문·키워드 검색 (예: 이사회, 강등)"
            className="w-full h-9 pl-8 pr-8 rounded-btn border border-primary-500/50 bg-white text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:border-primary-600"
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
      )}

      {/* 독학 학습법 컴팩트 안내 */}
      {showGuide && (
        <div className="rounded-card border border-primary-500/25 bg-primary-50/70 p-3 space-y-2 text-xs text-gray-700">
          <div className="flex items-center justify-between">
            <span className="font-bold text-primary-700 flex items-center gap-1.5">
              <Brain size={14} aria-hidden="true" />
              인지과학 기반 4단계 독학 루틴
            </span>
            <button type="button" onClick={() => setShowGuide(false)} className="text-gray-500 hover:text-gray-800">
              <X size={14} />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-1.5">
            <p className="rounded-btn bg-white/90 border border-gray-200/80 px-2.5 py-1.5">
              <strong className="text-gray-900">1. 간격반복</strong> · 맞히면 1·3·7·14·30일 자동 재출제
            </p>
            <p className="rounded-btn bg-white/90 border border-gray-200/80 px-2.5 py-1.5">
              <strong className="text-gray-900">2. 확신도 체크</strong> · 과신 오답 최우선, 찍은 답 내일 재확인
            </p>
            <p className="rounded-btn bg-white/90 border border-gray-200/80 px-2.5 py-1.5">
              <strong className="text-gray-900">3. 오답 원인·메모</strong> · 실수 유형 1탭 기록 + 핵심 조문 메모
            </p>
            <p className="rounded-btn bg-white/90 border border-gray-200/80 px-2.5 py-1.5">
              <strong className="text-gray-900">4. 교차 + CBT</strong> · 8과목 섞어 풀기 & 실전 50문항 점검
            </p>
          </div>
        </div>
      )}

      {/* 키워드 검색 결과 */}
      {searchQuery.trim().length >= 2 && (
        <div className="rounded-card border border-gray-200 bg-white p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-bold text-gray-900">
              &ldquo;{searchQuery.trim()}&rdquo; 검색 결과 ({searchResults.length}건)
            </p>
            {searchResults.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={() =>
                  startQuiz({
                    title: `검색: "${searchQuery.trim()}"`,
                    subtitle: `${searchResults.length}문항`,
                    mode: 'subject',
                    subjectId: null,
                    questions: searchResults,
                  })
                }
                icon={<Play size={13} />}
                className="h-7 text-xs px-2.5"
              >
                바로 풀기
              </Button>
            )}
          </div>
          {searchResults.length === 0 ? (
            <p className="text-xs text-gray-500 py-3 text-center">일치하는 문항이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-gray-100 max-h-60 overflow-y-auto">
              {searchResults.map((q) => (
                <li key={q.id} className="py-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      startQuiz({
                        title: `${year} ${q.subject_name} #${q.question_num}`,
                        mode: 'subject',
                        subjectId: q.subject_id,
                        questions: [q],
                      })
                    }
                    className="text-left flex-1 min-w-0 hover:text-primary-700"
                  >
                    <div className="flex items-center gap-1.5 mb-0.5">
                      <Badge variant="primary">{q.subject_name}</Badge>
                      <span className="text-[11px] text-gray-400">#{q.question_num}</span>
                    </div>
                    <p className="text-xs text-gray-800 line-clamp-1">{q.question}</p>
                  </button>
                  <ChevronRight size={14} className="text-gray-400 shrink-0" />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {loadingYear ? (
        <div className="rounded-card border border-gray-200 bg-white p-6 text-center text-xs text-gray-500">
          {year}년 사전공개문제를 불러오는 중...
        </div>
      ) : (
        <>
          {/* 2. 통합 학습 현황 스트립 (4개 카드 → 1줄 컴팩트 요약) */}
          <div className="rounded-card border border-gray-200 bg-white px-3.5 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-baseline gap-1.5 tabular-nums">
                <span className="text-xs font-semibold text-gray-500">진도</span>
                <span className="text-sm font-bold text-gray-900">
                  {stats.solved}/{stats.total}
                </span>
                <span className="text-xs font-bold text-primary-700">{solvedPct}%</span>
              </div>

              <div className="flex items-center gap-3 text-xs tabular-nums">
                <span className="inline-flex items-center gap-1 text-gray-700" title="장기 숙달 (4~5단계)">
                  <Trophy size={13} className="text-status-success-ink" aria-hidden="true" />
                  <strong className="text-gray-900">{stats.mastered}</strong>
                  <span className="text-gray-500 hidden min-[380px]:inline">숙달</span>
                </span>
                <span className="inline-flex items-center gap-1 text-gray-700" title="누적 정답률">
                  <Target size={13} className="text-accent-teal-ink" aria-hidden="true" />
                  <strong className="text-gray-900">{stats.accuracy !== null ? `${stats.accuracy}%` : '-'}</strong>
                </span>
                <span className="inline-flex items-center gap-1 text-gray-700" title="연속 학습일">
                  <Flame size={13} className="text-accent-amber-ink" aria-hidden="true" />
                  <strong className="text-gray-900">{stats.activity.streakDays}일</strong>
                </span>
              </div>
            </div>

            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-primary-600 transition-all"
                style={{ width: `${solvedPct}%` }}
              />
            </div>

            {(stats.dueCount > 0 || stats.overconfidentCount > 0 || stats.leechCount > 0) && (
              <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                {stats.dueCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStartSmartReview(20)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent-amber-light text-accent-amber-ink hover:opacity-85 transition-opacity"
                  >
                    <Sparkles size={11} aria-hidden="true" />
                    오늘 복습 {stats.dueCount}
                  </button>
                )}
                {stats.overconfidentCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStartWrongBank('overconfident')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-status-error-light text-status-error-ink hover:opacity-85 transition-opacity"
                  >
                    <AlertTriangle size={11} aria-hidden="true" />
                    과신 오답 {stats.overconfidentCount}
                  </button>
                )}
                {stats.leechCount > 0 && (
                  <button
                    type="button"
                    onClick={() => handleStartWrongBank('leech')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-gray-100 text-gray-700 hover:bg-gray-200 transition-colors"
                  >
                    취약 {stats.leechCount}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 3. 아이콘 중심 1-탭 빠른 학습 런처 */}
          <div className="space-y-2">
            {/* 오늘의 스마트 복습 1줄 배너 */}
            <button
              type="button"
              onClick={() => handleStartSmartReview(20)}
              className="w-full text-left rounded-card border border-primary-500/35 bg-gradient-to-r from-primary-50 via-white to-white px-3.5 py-2.5 flex items-center justify-between gap-3 hover:border-primary-600 hover:shadow-card transition-all group"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 h-9 rounded-lg bg-primary-600 text-white flex items-center justify-center shrink-0">
                  <Sparkles size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-gray-900 truncate">
                    오늘의 스마트 복습
                    <span className="ml-1.5 text-xs font-semibold text-primary-700">20문항</span>
                  </p>
                  <p className="text-[11px] text-gray-500 truncate">
                    {stats.dueCount > 0
                      ? `복습 예정 ${stats.dueCount}건 우선 · 과신 오답 자동 배치`
                      : '망각 시점 맞춤 복습 + 미풀이 교차 출제'}
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 h-8 px-3 rounded-btn bg-primary-600 text-white text-xs font-semibold shrink-0 group-hover:bg-primary-700 transition-colors">
                <Play size={13} className="fill-current" aria-hidden="true" />
                시작
              </span>
            </button>

            {/* 4대 핵심 모드 아이콘 타일 (모두 1-탭 즉시 시작) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {/* 실전 CBT */}
              <div className="rounded-card border border-gray-200 bg-white hover:border-primary-500/60 transition-colors flex flex-col justify-between overflow-hidden">
                <button
                  type="button"
                  onClick={() => handleStartMock(50)}
                  className="w-full text-left p-2.5 flex items-start gap-2.5 hover:bg-primary-50/40 transition-colors flex-1"
                >
                  <span className="w-8 h-8 rounded-lg bg-primary-light text-primary-700 flex items-center justify-center shrink-0">
                    <Clock size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 leading-tight">실전 CBT</p>
                    <p className="text-[11px] text-primary-700 font-semibold mt-0.5">50문항 · 50분</p>
                  </div>
                </button>
                <div className="px-2.5 py-1.5 border-t border-gray-100 bg-surface-soft/60 flex items-center justify-between gap-1 text-[11px]">
                  <span className="text-gray-500 truncate tabular-nums">
                    {recentMockSession
                      ? `최근 ${Math.round((recentMockSession.correct_count / Math.max(1, recentMockSession.total_count)) * 100)}점`
                      : '과목 비율 반영'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleStartMock(20)}
                    className="text-primary-700 font-semibold hover:underline shrink-0"
                  >
                    미니 20
                  </button>
                </div>
              </div>

              {/* 8과목 교차 */}
              <button
                type="button"
                onClick={() => handleStartInterleaved(24)}
                className="text-left rounded-card border border-gray-200 bg-white p-2.5 hover:border-primary-500/60 hover:bg-primary-50/30 transition-colors flex flex-col justify-between gap-2"
              >
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-accent-teal-light text-accent-teal-ink flex items-center justify-center shrink-0">
                    <Shuffle size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-gray-900 leading-tight">8과목 교차</p>
                    <p className="text-[11px] text-gray-500 mt-0.5">24문항 섞기</p>
                  </div>
                </div>
                <span className="text-[11px] text-accent-teal-ink font-semibold flex items-center justify-between">
                  유사 규정 구별
                  <ChevronRight size={13} aria-hidden="true" />
                </span>
              </button>

              {/* 오답 정복 */}
              <div className="rounded-card border border-gray-200 bg-white hover:border-primary-500/60 transition-colors flex flex-col justify-between overflow-hidden">
                <button
                  type="button"
                  disabled={stats.wrongNowCount === 0}
                  onClick={() => handleStartWrongBank('all')}
                  className="w-full text-left p-2.5 flex items-start gap-2.5 hover:bg-status-error-light/30 transition-colors flex-1 disabled:opacity-55 disabled:cursor-not-allowed"
                >
                  <span className="w-8 h-8 rounded-lg bg-status-error-light text-status-error-ink flex items-center justify-center shrink-0">
                    <RotateCcw size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 leading-tight">오답 정복</p>
                    <p className="text-[11px] text-status-error-ink font-semibold mt-0.5 tabular-nums">
                      {stats.wrongNowCount}건
                    </p>
                  </div>
                </button>
                <div className="px-2.5 py-1.5 border-t border-gray-100 bg-surface-soft/60 flex items-center gap-2 text-[11px] truncate">
                  {stats.overconfidentCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleStartWrongBank('overconfident')}
                      className="text-status-error-ink font-semibold hover:underline shrink-0"
                    >
                      과신 {stats.overconfidentCount}
                    </button>
                  ) : null}
                  {stats.guessCorrectCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => handleStartWrongBank('guess')}
                      className="text-accent-amber-ink font-semibold hover:underline shrink-0"
                    >
                      찍음 {stats.guessCorrectCount}
                    </button>
                  ) : null}
                  {stats.overconfidentCount === 0 && stats.guessCorrectCount === 0 && (
                    <span className="text-gray-400">오답 집중 교정</span>
                  )}
                </div>
              </div>

              {/* 별표 · 메모 */}
              <button
                type="button"
                disabled={bookmarkTotal === 0}
                onClick={handleStartBookmarks}
                className="text-left rounded-card border border-gray-200 bg-white p-2.5 hover:border-primary-500/60 hover:bg-accent-amber-light/30 transition-colors flex flex-col justify-between gap-2 disabled:opacity-55 disabled:cursor-not-allowed"
              >
                <div className="flex items-start gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-accent-amber-light text-accent-amber-ink flex items-center justify-center shrink-0">
                    <Bookmark size={16} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-gray-900 leading-tight">별표 · 메모</p>
                    <p className="text-[11px] text-gray-500 mt-0.5 tabular-nums">
                      ★ {stats.bookmarkedCount} · 메모 {stats.memoCount}
                    </p>
                  </div>
                </div>
                <span className="text-[11px] text-accent-amber-ink font-semibold flex items-center justify-between">
                  {bookmarkTotal > 0 ? '바로 회독' : '저장된 문항 없음'}
                  {bookmarkTotal > 0 && <ChevronRight size={13} aria-hidden="true" />}
                </span>
              </button>
            </div>
          </div>

          {/* 4. 8과목 집중 학습 — 아이콘 + 제자리 접기/펼치기(아코디언) */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-0.5">
              <h3 className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                <Layers size={14} className="text-primary-700" aria-hidden="true" />
                과목별 집중 학습 (8과목)
              </h3>
              <span className="text-[11px] text-gray-400">과목 탭 → 바로 시작</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-start">
              {stats.subjects.map((s) => {
                const Icon = SUBJECT_ICONS[s.id] ?? Layers
                const pct = s.total > 0 ? Math.round((s.solved / s.total) * 100) : 0
                const acc = s.attempts > 0 ? Math.round((s.correct / s.attempts) * 100) : null
                const isOpen = expandedSubject === s.id
                const isWeak = stats.weakestSubjectId === s.id
                const isDone = s.solved === s.total && s.total > 0

                return (
                  <div
                    key={s.id}
                    className={clsx(
                      'rounded-card border bg-white transition-all overflow-hidden',
                      isOpen
                        ? 'border-primary-600 ring-1 ring-primary-600/20 shadow-card'
                        : 'border-gray-200 hover:border-primary-500/50'
                    )}
                  >
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setExpandedSubject((cur) => (cur === s.id ? null : s.id))}
                      className="w-full text-left px-3 py-2.5 flex items-center gap-2.5"
                    >
                      <span
                        className={clsx(
                          'w-8 h-8 rounded-lg flex items-center justify-center shrink-0',
                          isDone
                            ? 'bg-status-success-light text-status-success-ink'
                            : isWeak
                              ? 'bg-status-error-light text-status-error-ink'
                              : 'bg-primary-light text-primary-700'
                        )}
                      >
                        <Icon size={16} aria-hidden="true" />
                      </span>

                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-sm font-bold text-gray-900 truncate">{s.name}</span>
                            {isWeak && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-status-error-light text-status-error-ink shrink-0">
                                보완
                              </span>
                            )}
                            {s.due > 0 && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-accent-amber-light text-accent-amber-ink shrink-0 tabular-nums">
                                복습 {s.due}
                              </span>
                            )}
                            {isDone && (
                              <CheckCircle2 size={13} className="text-status-success-ink shrink-0" aria-label="완료" />
                            )}
                          </div>
                          <span className="text-[11px] text-gray-500 tabular-nums shrink-0">
                            {s.solved}/{s.total}
                            {acc !== null && <span className="ml-1 font-semibold text-gray-700">· {acc}%</span>}
                          </span>
                        </div>

                        <div className="h-1 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className={clsx(
                              'h-full rounded-full transition-all',
                              isDone ? 'bg-status-success' : 'bg-primary-600'
                            )}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>

                      <ChevronDown
                        size={16}
                        aria-hidden="true"
                        className={clsx(
                          'text-gray-400 shrink-0 transition-transform duration-150',
                          isOpen && 'rotate-180 text-primary-600'
                        )}
                      />
                    </button>

                    {/* 제자리 아코디언 옵션 패널 */}
                    {isOpen && (
                      <div className="border-t border-gray-100 bg-surface-soft/80 px-3 py-2.5 space-y-2">
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleStartSubject(s.id, 'unseen_first')}
                          icon={<Play size={13} className="fill-current" />}
                          className="w-full h-8 text-xs"
                        >
                          {s.solved > 0 ? '복습·미풀이 이어서 풀기' : '바로 학습 시작'}
                        </Button>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartSubject(s.id, 'sequential')}
                            className="flex-1 inline-flex items-center justify-center gap-1 h-7 px-2 rounded-btn border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 hover:border-primary-500 hover:text-primary-700 transition-colors"
                          >
                            <ListOrdered size={12} aria-hidden="true" />
                            순차
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartSubject(s.id, 'random20')}
                            className="flex-1 inline-flex items-center justify-center gap-1 h-7 px-2 rounded-btn border border-gray-200 bg-white text-[11px] font-semibold text-gray-700 hover:border-primary-500 hover:text-primary-700 transition-colors"
                          >
                            <Shuffle size={12} aria-hidden="true" />
                            랜덤 20
                          </button>
                          <button
                            type="button"
                            disabled={s.wrongNow === 0}
                            onClick={() => handleStartSubject(s.id, 'wrong_only')}
                            className="flex-1 inline-flex items-center justify-center gap-1 h-7 px-2 rounded-btn border border-gray-200 bg-white text-[11px] font-semibold text-status-error-ink hover:border-status-error disabled:opacity-45 disabled:text-gray-400 disabled:cursor-not-allowed transition-colors tabular-nums"
                          >
                            <RotateCcw size={12} aria-hidden="true" />
                            오답 {s.wrongNow}
                          </button>
                          {s.solved > 0 && (
                            <button
                              type="button"
                              disabled={resetting}
                              onClick={() => void handleResetSubject(s.id, s.name)}
                              title="이 과목 학습 기록 초기화"
                              aria-label={`${s.name} 학습 기록 초기화`}
                              className="inline-flex items-center justify-center w-7 h-7 rounded-btn border border-gray-200 bg-white text-gray-400 hover:text-status-error-ink hover:border-status-error/40 shrink-0 transition-colors"
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </section>

          {/* 5. 최근 학습 · CBT 기록 (컴팩트) */}
          {sessions.length > 0 && (
            <section className="space-y-1.5">
              <div className="flex items-center justify-between px-0.5">
                <h3 className="text-xs font-bold text-gray-700 flex items-center gap-1.5">
                  <History size={13} className="text-gray-500" aria-hidden="true" />
                  최근 기록
                </h3>
                {sessions.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllSessions((v) => !v)}
                    className="text-[11px] font-semibold text-primary-700 hover:underline"
                  >
                    {showAllSessions ? '접기' : `전체 ${Math.min(10, sessions.length)}건`}
                  </button>
                )}
              </div>
              <div className="rounded-card border border-gray-200 bg-white overflow-hidden">
                <ul className="divide-y divide-gray-100">
                  {visibleSessions.map((s) => {
                    const pct = s.total_count > 0 ? Math.round((s.correct_count / s.total_count) * 100) : 0
                    const subjName = s.subject_id
                      ? EXAM4_SUBJECTS.find((x) => x.id === s.subject_id)?.shortName ?? s.subject_id
                      : '전 과목'
                    return (
                      <li key={s.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Badge variant={s.mode === 'mock' ? 'primary' : 'default'}>
                            {MODE_LABELS[s.mode] ?? s.mode}
                          </Badge>
                          <span className="font-medium text-gray-800 truncate">
                            {s.exam_year} · {subjName}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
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
              </div>
            </section>
          )}
        </>
      )}
    </div>
  )
}
