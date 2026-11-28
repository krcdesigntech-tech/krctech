/**
 * 실무요령·시설정보 동기화 (서버 전용, service role 클라이언트).
 * scripts/ingest-guidelines.mjs 와 관리자 '지금 동기화'·주간 cron(/api/guidelines/sync)이 함께 쓴다.
 *
 * 원본: 조사설계실무요령 대시보드(GitHub Pages). 원본을 고치지 않는 단방향 동기화.
 * - index.html·app.js 의 ?v= 해시로 버전을 보고 같으면 건너뛴다(force 로 다시).
 * - 절은 content_hash 가 바뀐 것만 쓰고, 원본에서 사라진 절은 지운다.
 * - 시설은 시설코드로 upsert, 원본에서 사라진 시설은 retired_at 을 찍는다(지우지 않음).
 */

import type { SupabaseClient } from '@supabase/supabase-js'
import {
  ORIGIN_BASE,
  extractAssignedJson,
  extractFacVersion,
  extractVersions,
  facilityRows,
  facilityStatRows,
  facilityTypeRows,
  sectionRows,
  termRows,
  volumeRow,
  type RawFacilityData,
  type RawGlossary,
  type RawGuidelineData,
} from './source'

export type FetchText = (path: string) => Promise<string>

export interface SyncOptions {
  force?: boolean
  /** null 이면 받기·변환만 하고 쓰지 않는다 */
  db: SupabaseClient | null
  fetchText?: FetchText
  log?: (line: string) => void
}

export interface SyncResult {
  source: 'guidelines' | 'facilities'
  version: string
  skipped: boolean
  stats: Record<string, unknown>
}

export const fetchFromOrigin: FetchText = async (path) => {
  const res = await fetch(`${ORIGIN_BASE}/${path}`, {
    headers: { 'User-Agent': 'krctech-guidelines-sync' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error(`${path} 받기 실패 (HTTP ${res.status})`)
  return res.text()
}

async function upsertChunks(db: SupabaseClient, table: string, rows: object[], onConflict: string, size: number) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await db.from(table).upsert(rows.slice(i, i + size), { onConflict })
    if (error) throw new Error(`${table} 쓰기 실패: ${error.message}`)
  }
}

async function storedVersion(db: SupabaseClient, source: string): Promise<string | null> {
  const { data, error } = await db.from('reference_sync_state').select('version').eq('source', source).maybeSingle()
  if (error) throw new Error(`동기화 상태 읽기 실패: ${error.message} (마이그레이션 00026 적용 여부 확인)`)
  return (data as { version: string } | null)?.version ?? null
}

async function saveState(db: SupabaseClient, source: string, version: string, stats: Record<string, unknown>) {
  const { error } = await db
    .from('reference_sync_state')
    .upsert({ source, version, origin_url: ORIGIN_BASE, stats, synced_at: new Date().toISOString() }, { onConflict: 'source' })
  if (error) throw new Error(`동기화 상태 저장 실패: ${error.message}`)
}

export async function syncGuidelines(opts: SyncOptions): Promise<SyncResult> {
  const get = opts.fetchText ?? fetchFromOrigin
  const log = opts.log ?? (() => {})
  const { db } = opts
  const versions = extractVersions(await get('index.html'))
  const version = `${versions['data/data.js'] ?? '?'}+${versions['data/glossary.js'] ?? '?'}`
  log(`실무요령 버전 ${version}`)
  if (db && !opts.force && (await storedVersion(db, 'guidelines')) === version) {
    log('원본 버전이 같아 건너뜁니다')
    return { source: 'guidelines', version, skipped: true, stats: {} }
  }

  const data = extractAssignedJson<RawGuidelineData>(await get('data/data.js'), 'KRC_DATA')
  const glossary = extractAssignedJson<RawGlossary>(await get('data/glossary.js'), 'KRC_TERMS')
  const vols = data.vols.map(volumeRow)
  const sections = data.vols.flatMap(sectionRows)
  const terms = termRows(glossary)
  const tables = sections.reduce((n, s) => n + s.table_index.length, 0)
  const stats: Record<string, unknown> = { volumes: vols.length, sections: sections.length, tables, terms: terms.length }
  log(`편 ${vols.length} · 절 ${sections.length} · 표 ${tables} · 용어 ${terms.length}`)
  if (!db) return { source: 'guidelines', version, skipped: false, stats }

  const now = new Date().toISOString()
  await upsertChunks(db, 'guideline_volumes', vols.map((v) => ({ ...v, updated_at: now })), 'id', 50)

  // PostgREST 는 한 번에 최대 1000행만 돌려주므로 나눠 읽는다
  const known = new Map<string, string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('guideline_sections')
      .select('id, content_hash')
      .order('id')
      .range(from, from + 999)
    if (error) throw new Error(`기존 절 읽기 실패: ${error.message}`)
    for (const r of (data ?? []) as Array<{ id: string; content_hash: string }>) known.set(r.id, r.content_hash)
    if (!data || data.length < 1000) break
  }
  const changed = sections.filter((s) => known.get(s.id) !== s.content_hash)
  log(`바뀐 절 ${changed.length} (새 절 ${sections.filter((s) => !known.has(s.id)).length})`)

  // 순서가 바뀐 기존 절은 (volume_id, sort_order) 유일 조건에 걸리지 않게 먼저 음수 자리로 비켜 둔다
  for (const s of changed.filter((x) => known.has(x.id))) {
    const { error: e } = await db
      .from('guideline_sections')
      .update({ sort_order: -1 - s.sort_order - s.volume_id * 100000 })
      .eq('id', s.id)
    if (e) throw new Error(`절 순서 비키기 실패: ${e.message}`)
  }
  await upsertChunks(db, 'guideline_sections', changed.map((s) => ({ ...s, updated_at: now })), 'id', 40)

  const ids = new Set(sections.map((s) => s.id))
  const gone = Array.from(known.keys()).filter((id) => !ids.has(id))
  if (gone.length) {
    const { error: e } = await db.from('guideline_sections').delete().in('id', gone)
    if (e) throw new Error(`사라진 절 지우기 실패: ${e.message}`)
    log(`원본에서 사라진 절 ${gone.length}개 지움`)
  }

  await upsertChunks(db, 'guideline_terms', terms.map((t) => ({ ...t, updated_at: now })), 'term', 200)
  Object.assign(stats, { changed: changed.length, removed: gone.length })
  await saveState(db, 'guidelines', version, stats)
  return { source: 'guidelines', version, skipped: false, stats }
}

export async function syncFacilities(opts: SyncOptions): Promise<SyncResult> {
  const get = opts.fetchText ?? fetchFromOrigin
  const log = opts.log ?? (() => {})
  const { db } = opts
  const version = extractFacVersion(await get('js/app.js').catch(() => '')) ?? 'unknown'
  log(`시설정보 버전 ${version}`)
  if (db && !opts.force && version !== 'unknown' && (await storedVersion(db, 'facilities')) === version) {
    log('원본 버전이 같아 건너뜁니다')
    return { source: 'facilities', version, skipped: true, stats: {} }
  }

  const fac = extractAssignedJson<RawFacilityData>(await get('data/fac.js'), 'KRC_FAC')
  const types = facilityTypeRows(fac)
  const rows = facilityRows(fac)
  const statRows = facilityStatRows(fac)
  const stats: Record<string, unknown> = { types: types.length, facilities: rows.length, source: fac.source, dates: fac.dates }
  log(`종류 ${types.length} · 시설 ${rows.length}`)
  for (const t of types) log(`  ${t.label} ${t.facility_count} (기준 ${t.data_date ?? '-'})`)
  if (!db) return { source: 'facilities', version, skipped: false, stats }

  const now = new Date().toISOString()
  await upsertChunks(db, 'facility_types', types.map((t) => ({ ...t, updated_at: now })), 'key', 50)
  await upsertChunks(db, 'facilities', rows.map((r) => ({ ...r, updated_at: now })), 'code', 1000)
  await upsertChunks(db, 'facility_stats', statRows.map((s) => ({ ...s, updated_at: now })), 'type_label', 50)

  const codes = new Set(rows.map((r) => r.code))
  const active: string[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('facilities')
      .select('code')
      .is('retired_at', null)
      .order('code')
      .range(from, from + 999)
    if (error) throw new Error(`시설 목록 읽기 실패: ${error.message}`)
    active.push(...((data ?? []) as Array<{ code: string }>).map((r) => r.code))
    if (!data || data.length < 1000) break
  }
  const gone = active.filter((c) => !codes.has(c))
  for (let i = 0; i < gone.length; i += 500) {
    const { error } = await db.from('facilities').update({ retired_at: now }).in('code', gone.slice(i, i + 500))
    if (error) throw new Error(`사라진 시설 표시 실패: ${error.message}`)
  }
  if (gone.length) log(`원본에서 사라진 시설 ${gone.length}곳 표시`)

  stats.retired = gone.length
  await saveState(db, 'facilities', version, stats)
  return { source: 'facilities', version, skipped: false, stats }
}
