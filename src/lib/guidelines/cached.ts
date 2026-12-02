/**
 * 실무요령·시설정보 서버 데이터 캐시 (`unstable_cache`, 1시간 · 동기화 시 'guidelines' 태그로 무효화).
 *
 * 실무요령 7개 편·용어·표·시설 종류·지역 목록은 동기화(POST /api/guidelines/sync) 때만 바뀌는
 * 정적 참고 자료다. 매 요청마다 Supabase 를 다시 조회하지 않도록 서버 캐시에 둔다.
 * 모든 호출 화면은 미들웨어의 로그인·본인확인 관문 뒤에 있다.
 */
import { unstable_cache } from 'next/cache'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  facilityRegions,
  getFacility,
  getSection,
  getSectionsByIds,
  getSyncState,
  getToc,
  listFacilityStats,
  listFacilityTypes,
  listTables,
  listTerms,
  listVolumes,
} from './queries'

const OPTS = { revalidate: 3600, tags: ['guidelines'] }

export const getCachedVolumes = unstable_cache(
  async () => listVolumes(createAdminClient()),
  ['guide-volumes'],
  OPTS
)

export const getCachedToc = unstable_cache(
  async (volumeId: number) => getToc(createAdminClient(), volumeId),
  ['guide-toc'],
  OPTS
)

export const getCachedSection = unstable_cache(
  async (id: string) => getSection(createAdminClient(), id),
  ['guide-section'],
  OPTS
)

export const getCachedSectionsByIds = unstable_cache(
  async (idsKey: string) => {
    const ids = idsKey ? idsKey.split(',') : []
    return getSectionsByIds(createAdminClient(), ids)
  },
  ['guide-sections-by-ids'],
  OPTS
)

export const getCachedTerms = unstable_cache(
  async () => listTerms(createAdminClient()),
  ['guide-terms'],
  OPTS
)

export const getCachedTables = unstable_cache(
  async (volumeId: number | null) =>
    listTables(createAdminClient(), { volumeId: volumeId ?? undefined }),
  ['guide-tables'],
  OPTS
)

export const getCachedFacilityTypes = unstable_cache(
  async () => listFacilityTypes(createAdminClient()),
  ['guide-facility-types'],
  OPTS
)

export const getCachedFacilityStats = unstable_cache(
  async () => listFacilityStats(createAdminClient()),
  ['guide-facility-stats'],
  OPTS
)

export const getCachedSyncEntries = unstable_cache(
  async () => Array.from((await getSyncState(createAdminClient())).entries()),
  ['guide-sync-state'],
  OPTS
)

/** 시설 종류별 시도→시군구 목록(1만여 행 집계). 캐시 전에는 페이지마다 10회 이상 연속 조회했다. */
export const getCachedFacilityRegionEntries = unstable_cache(
  async (typeKey: string) => Array.from((await facilityRegions(createAdminClient(), typeKey)).entries()),
  ['guide-facility-regions'],
  OPTS
)

export const getCachedFacility = unstable_cache(
  async (code: string) => getFacility(createAdminClient(), code),
  ['guide-facility-one'],
  OPTS
)
