import { notFound } from 'next/navigation'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentProfile } from '@/lib/supabase/auth'

/**
 * 관리자 화면용 활동 조회.
 *
 * 미들웨어가 /admin 을 관리자에게만 열지만, 여기서는 service_role 로 모든 사용자의 기록을 읽으므로
 * 페이지마다 한 번 더 관리자인지 확인한다(requireAdminPage).
 */

export type ActivityType = 'users' | 'verified' | 'views' | 'logins' | 'questions' | 'documents'

export const ACTIVITY_LABEL: Record<ActivityType, string> = {
  users: '전체 사용자',
  verified: '본인확인 완료 직원',
  views: '페이지 조회',
  logins: '로그인',
  questions: '농공AI 질문',
  documents: '올린 문서',
}

export function isActivityType(v: string): v is ActivityType {
  return v in ACTIVITY_LABEL
}

export const WINDOW_DAYS = 30
const KST_OFFSET_MS = 9 * 60 * 60 * 1000

/** ISO 시각 → 한국 날짜(YYYY-MM-DD) */
export function kstDate(iso: string): string {
  return new Date(new Date(iso).getTime() + KST_OFFSET_MS).toISOString().slice(0, 10)
}

/** 한국 날짜 하루의 [시작, 끝) ISO 범위 */
export function kstDayRange(date: string): [string, string] {
  const start = new Date(`${date}T00:00:00+09:00`)
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
  return [start.toISOString(), end.toISOString()]
}

export function isKstDate(v: string | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00+09:00`))
}

/** 최근 n일의 한국 날짜 목록(오래된 것부터) */
export function recentKstDates(n: number): string[] {
  const today = kstDate(new Date().toISOString())
  const base = new Date(`${today}T00:00:00+09:00`).getTime()
  return Array.from({ length: n }, (_, i) => kstDate(new Date(base - (n - 1 - i) * 86400000).toISOString()))
}

export function windowStartISO(): string {
  return new Date(Date.now() - WINDOW_DAYS * 86400000).toISOString()
}

export function formatKst(iso: string | null | undefined, withYear = false): string {
  if (!iso) return '-'
  return new Date(iso).toLocaleString('ko-KR', {
    timeZone: 'Asia/Seoul',
    ...(withYear ? { year: '2-digit' } : {}),
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export async function requireAdminPage() {
  const profile = await getCurrentProfile()
  if (profile?.role !== 'admin') notFound()
}

export interface Person {
  id: string
  full_name: string | null
  email: string | null
  company_id: string | null
  access_status: string | null
  role: string | null
  department: string | null
  avatar_url: string | null
  created_at: string | null
  verified_at: string | null
}

const PERSON_COLUMNS =
  'id, full_name, email, company_id, access_status, role, department, avatar_url, created_at, verified_at'

export async function loadPeople(ids?: string[]): Promise<Map<string, Person>> {
  const db = createAdminClient()
  const map = new Map<string, Person>()
  if (ids && ids.length === 0) return map
  let q = db.from('profiles').select(PERSON_COLUMNS)
  if (ids) q = q.in('id', Array.from(new Set(ids)).slice(0, 1000))
  const { data } = await q
  for (const p of (data ?? []) as Person[]) map.set(p.id, p)
  return map
}

export async function loadPerson(id: string): Promise<Person | null> {
  const { data } = await createAdminClient().from('profiles').select(PERSON_COLUMNS).eq('id', id).maybeSingle()
  return (data as Person | null) ?? null
}

export interface ActivityEvent {
  at: string
  userId: string | null
  /** 사람이 읽는 내용: 경로, 질문, 문서 이름 등 */
  detail: string
  /** 보조 정보: 모델, 로그인 방법, 상태 등 */
  meta?: string
}

interface EventQuery {
  date?: string
  userId?: string
  limit?: number
}

const PATH_LABEL: Array<[RegExp, string]> = [
  [/^\/dashboard$/, '홈'],
  [/^\/ai/, '농공AI'],
  [/^\/guidelines\/facilities/, '시설정보'],
  [/^\/guidelines/, '실무요령'],
  [/^\/notes/, '기술사노트'],
  [/^\/exam/, '3급TEST'],
  [/^\/projects/, '내 사업'],
  [/^\/documents/, '문서'],
  [/^\/history/, '질문 기록'],
  [/^\/more/, '더보기'],
  [/^\/admin/, '관리자'],
  [/^\/legal/, '법령'],
]

export function pathLabel(path: string): string {
  for (const [re, label] of PATH_LABEL) if (re.test(path)) return label
  return path
}

function timeRange(q: EventQuery): [string, string | null] {
  if (q.date) return kstDayRange(q.date)
  return [windowStartISO(), null]
}

export async function loadEvents(type: ActivityType, q: EventQuery = {}): Promise<ActivityEvent[]> {
  const db = createAdminClient()
  const limit = Math.min(q.limit ?? 300, 1000)
  const [from, to] = timeRange(q)

  if (type === 'views' || type === 'logins') {
    let query = db
      .from('activity_logs')
      .select('user_id, metadata, created_at')
      .eq('action', type === 'views' ? 'page_view' : 'login')
      .gte('created_at', from)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (to) query = query.lt('created_at', to)
    if (q.userId) query = query.eq('user_id', q.userId)
    const { data } = await query
    return (data ?? []).map((r) => {
      const m = (r.metadata ?? {}) as Record<string, unknown>
      if (type === 'views') {
        const path = String(m.path ?? '')
        return {
          at: r.created_at as string,
          userId: r.user_id as string | null,
          detail: pathLabel(path),
          meta: [path, platformLabel(m.platform)].filter(Boolean).join(' · '),
        }
      }
      return {
        at: r.created_at as string,
        userId: r.user_id as string | null,
        detail: m.provider === 'google' ? '구글 로그인' : `${m.provider ?? '로그인'}`,
        meta: platformLabel(m.platform) ?? undefined,
      }
    })
  }

  if (type === 'questions') {
    let query = db
      .from('qa_logs')
      .select('user_id, question, status, model_used, created_at')
      .gte('created_at', from)
      .order('created_at', { ascending: false })
      .limit(limit)
    if (to) query = query.lt('created_at', to)
    if (q.userId) query = query.eq('user_id', q.userId)
    const { data } = await query
    return (data ?? []).map((r) => ({
      at: r.created_at as string,
      userId: r.user_id as string | null,
      detail: String(r.question ?? ''),
      meta: [modelLabel(r.model_used as string | null), r.status === 'success' ? null : (r.status as string)]
        .filter(Boolean)
        .join(' · '),
    }))
  }

  if (type === 'documents') {
    // 문서는 기간 제한 없이 최근 것부터(날짜를 고르면 그날만)
    let query = db
      .from('documents')
      .select('user_id, original_name, name, status, scope, created_at')
      .order('created_at', { ascending: false })
      .limit(limit)
    if (q.date) query = query.gte('created_at', from).lt('created_at', to!)
    if (q.userId) query = query.eq('user_id', q.userId)
    const { data } = await query
    return (data ?? []).map((r) => ({
      at: r.created_at as string,
      userId: r.user_id as string | null,
      detail: String(r.original_name ?? r.name ?? ''),
      meta: [r.scope === 'shared' ? '공유' : null, r.status as string].filter(Boolean).join(' · '),
    }))
  }

  return []
}

function platformLabel(v: unknown): string | null {
  if (v === 'mobile') return '모바일'
  if (v === 'pc') return 'PC'
  return null
}

function modelLabel(model: string | null): string | null {
  if (!model) return null
  if (model.includes('haiku')) return 'Haiku'
  if (model.includes('sonnet')) return 'Sonnet'
  if (model.includes('opus')) return 'Opus'
  return model
}

/** 사용자별 집계(많은 순) */
export function countByUser(events: ActivityEvent[]): Array<{ userId: string; count: number; last: string }> {
  const m = new Map<string, { count: number; last: string }>()
  for (const e of events) {
    if (!e.userId) continue
    const cur = m.get(e.userId)
    if (cur) cur.count++
    else m.set(e.userId, { count: 1, last: e.at })
  }
  return Array.from(m, ([userId, v]) => ({ userId, ...v })).sort((a, b) => b.count - a.count)
}

/** 화면별 집계(조회수 상세용) */
export function countByDetail(events: ActivityEvent[]): Array<{ label: string; count: number }> {
  const m = new Map<string, number>()
  for (const e of events) m.set(e.detail, (m.get(e.detail) ?? 0) + 1)
  return Array.from(m, ([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}

export interface DailyRow {
  date: string
  views: number
  logins: number
  questions: number
}

export interface Overview {
  daily: DailyRow[]
  totalUsers: number
  newUsers: number
  verifiedUsers: number
  pendingUsers: number
  totalDocuments: number
  views: number
  viewers: number
  logins: number
  questions: number
  askers: number
}

export async function loadOverview(): Promise<Overview> {
  const db = createAdminClient()
  const since = windowStartISO()

  const [logsRes, qaRes, profilesRes, docsRes] = await Promise.all([
    db
      .from('activity_logs')
      .select('user_id, action, created_at')
      .in('action', ['page_view', 'login'])
      .gte('created_at', since)
      .limit(20000),
    db.from('qa_logs').select('user_id, created_at').gte('created_at', since).limit(20000),
    db.from('profiles').select('role, access_status, created_at'),
    db.from('documents').select('*', { count: 'exact', head: true }),
  ])

  const dates = recentKstDates(WINDOW_DAYS)
  const daily = new Map<string, DailyRow>(dates.map((d) => [d, { date: d, views: 0, logins: 0, questions: 0 }]))
  const viewers = new Set<string>()
  let views = 0
  let logins = 0
  for (const r of logsRes.data ?? []) {
    const row = daily.get(kstDate(r.created_at as string))
    if (r.action === 'page_view') {
      views++
      if (r.user_id) viewers.add(r.user_id as string)
      if (row) row.views++
    } else {
      logins++
      if (row) row.logins++
    }
  }
  const askers = new Set<string>()
  for (const r of qaRes.data ?? []) {
    if (r.user_id) askers.add(r.user_id as string)
    const row = daily.get(kstDate(r.created_at as string))
    if (row) row.questions++
  }

  const profiles = (profilesRes.data ?? []) as Array<{ role: string; access_status: string; created_at: string }>
  const verifiedUsers = profiles.filter((p) => p.role === 'admin' || p.access_status === 'verified').length

  return {
    daily: Array.from(daily.values()),
    totalUsers: profiles.length,
    newUsers: profiles.filter((p) => p.created_at >= since).length,
    verifiedUsers,
    pendingUsers: profiles.length - verifiedUsers,
    totalDocuments: docsRes.count ?? 0,
    views,
    viewers: viewers.size,
    logins,
    questions: (qaRes.data ?? []).length,
    askers: askers.size,
  }
}
