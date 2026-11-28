/**
 * 조사설계실무요령 + 시설정보 가져오기 (로컬 실행, tsx).
 *
 *   npm run ingest:guidelines                       # 원본 버전이 바뀐 것만
 *   npm run ingest:guidelines -- --only facilities  # 시설정보만 (guidelines | facilities)
 *   npm run ingest:guidelines -- --dry-run          # 받기·변환만, DB 쓰기 없음
 *   npm run ingest:guidelines -- --force            # 버전이 같아도 다시
 *   npm run ingest:guidelines -- --from ./dl        # 받아 둔 파일(index.html, data/*.js, js/app.js)에서
 *
 * 동기화 규칙은 src/lib/guidelines/sync.ts (관리자 '지금 동기화'·주간 cron 과 같은 코드).
 *
 * 필요한 env (.env.local 자동 로드): NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 * 선행 마이그레이션: 00026_create_guidelines.sql, 00027_create_facilities.sql
 */

import { readFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import { fetchFromOrigin, syncFacilities, syncGuidelines } from '../src/lib/guidelines/sync.ts'

function loadEnv() {
  for (const f of ['.env.local', '.env']) {
    const p = resolve(process.cwd(), f)
    if (!existsSync(p)) continue
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
}
loadEnv()

function parseArgs(argv) {
  const a = { only: null, dryRun: false, force: false, from: null }
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') a.only = argv[++i]
    else if (argv[i] === '--dry-run') a.dryRun = true
    else if (argv[i] === '--force') a.force = true
    else if (argv[i] === '--from') a.from = argv[++i]
  }
  if (a.only && !['guidelines', 'facilities'].includes(a.only)) throw new Error('--only 는 guidelines | facilities')
  return a
}
const ARGS = parseArgs(process.argv.slice(2))

function db() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 필요')
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

const opts = {
  db: ARGS.dryRun ? null : db(),
  force: ARGS.force,
  fetchText: ARGS.from ? async (p) => readFileSync(join(resolve(ARGS.from), p), 'utf8') : fetchFromOrigin,
  log: (line) => console.log(`  ${line}`),
}

if (!ARGS.only || ARGS.only === 'guidelines') {
  console.log('\n▶ 실무요령')
  await syncGuidelines(opts)
}
if (!ARGS.only || ARGS.only === 'facilities') {
  console.log('\n▶ 시설정보')
  await syncFacilities(opts)
}
console.log(ARGS.dryRun ? '\n✅ 시험 실행 끝 (DB 쓰기 없음)' : '\n✅ 동기화 끝')
