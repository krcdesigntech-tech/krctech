/**
 * 직원 명부 가져오기 (로컬 실행, tsx).
 *
 *   npx tsx scripts/import-employee-roster.mjs --file "<사번·이메일 엑셀>" [--dry-run] [--deactivate-missing]
 *
 * 엑셀 첫 시트의 A열=사번(7자리), B열=회사 메일(@ekr.or.kr). 첫 줄은 제목.
 * 회사 메일은 ROSTER_PEPPER 로 암호화해 employee_roster.email_enc 에 넣는다.
 * 이미 계정에 연결된 사번(claimed_user_id)과 잠금 기록은 건드리지 않는다.
 *
 * 필요한 환경 변수: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, ROSTER_PEPPER
 *   (운영 서버의 ROSTER_PEPPER 와 같은 값이어야 서버가 주소를 풀 수 있다)
 *
 * 화면·로그에 사번이나 메일 주소를 찍지 않는다. 건수만 알린다.
 */
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import XLSX from 'xlsx'
import { createClient } from '@supabase/supabase-js'
import {
  encryptEmail,
  decryptEmail,
  isCompanyEmail,
  isValidEmployeeNumber,
  normalizeEmail,
  normalizeEmployeeNumber,
} from '../src/lib/auth/employee-verify.ts'

function loadEnv() {
  for (const f of ['.env.local', '.env']) {
    const p = resolve(process.cwd(), f)
    if (!existsSync(p)) continue
    for (const line of readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
}
loadEnv()

const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const value = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const file = value('--file')
const dryRun = flag('--dry-run')
const deactivateMissing = flag('--deactivate-missing')
const pepper = process.env.ROSTER_PEPPER || ''
const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY

if (!file || !existsSync(file)) {
  console.error('엑셀 파일을 --file 로 지정해 주세요.')
  process.exit(1)
}
if (pepper.length < 32) {
  console.error('ROSTER_PEPPER 가 없거나 너무 짧습니다(32자 이상).')
  process.exit(1)
}

const sheet = XLSX.readFile(file).Sheets[XLSX.readFile(file).SheetNames[0]]
const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }).slice(1)

const seen = new Map()
const skipped = { emptyRow: 0, badNumber: 0, badEmail: 0, duplicate: 0 }
for (const row of rows) {
  const number = normalizeEmployeeNumber(row[0])
  const email = normalizeEmail(row[1])
  if (!String(row[0] ?? '').trim() && !email) {
    skipped.emptyRow++
    continue
  }
  if (!isValidEmployeeNumber(number)) {
    skipped.badNumber++
    continue
  }
  if (!isCompanyEmail(email)) {
    skipped.badEmail++
    continue
  }
  if (seen.has(number)) skipped.duplicate++
  seen.set(number, email)
}

console.log(`엑셀 ${rows.length}줄 → 가져올 사번 ${seen.size}건`)
console.log(`제외: 빈 줄 ${skipped.emptyRow}, 사번 형식 ${skipped.badNumber}, 회사 메일 아님 ${skipped.badEmail}, 중복 ${skipped.duplicate}`)

// 암호화가 제대로 되는지 한 건으로 확인(값은 찍지 않는다).
const sample = seen.values().next().value
if (sample && decryptEmail(encryptEmail(sample, pepper), pepper) !== sample) {
  console.error('암호화 확인에 실패했습니다.')
  process.exit(1)
}

if (dryRun) {
  console.log('--dry-run: DB 에는 쓰지 않았습니다.')
  process.exit(0)
}
if (!url || !key) {
  console.error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 필요합니다.')
  process.exit(1)
}

const db = createClient(url, key, { auth: { persistSession: false } })
const payload = Array.from(seen, ([employee_number, email]) => ({
  employee_number,
  email_enc: encryptEmail(email, pepper),
  is_active: true,
  updated_at: new Date().toISOString(),
}))

let written = 0
for (let i = 0; i < payload.length; i += 500) {
  const batch = payload.slice(i, i + 500)
  // 충돌 시 위 네 칸만 갱신된다 — 연결(claimed_*)·잠금 기록은 그대로 남는다.
  const { error } = await db.from('employee_roster').upsert(batch, { onConflict: 'employee_number' })
  if (error) {
    console.error(`쓰기 실패(${i}번째 묶음): ${error.message}`)
    process.exit(1)
  }
  written += batch.length
}
console.log(`명부 ${written}건을 넣었습니다.`)

if (deactivateMissing) {
  // 이번 엑셀에 없는 사번은 퇴직 등으로 보고 비활성화한다(지우지 않는다).
  const { data: all, error } = await db.from('employee_roster').select('employee_number').eq('is_active', true).limit(100000)
  if (error) {
    console.error(`명부 조회 실패: ${error.message}`)
    process.exit(1)
  }
  const missing = (all ?? []).map((r) => r.employee_number).filter((n) => !seen.has(n))
  for (let i = 0; i < missing.length; i += 500) {
    const { error: e } = await db
      .from('employee_roster')
      .update({ is_active: false, updated_at: new Date().toISOString() })
      .in('employee_number', missing.slice(i, i + 500))
    if (e) {
      console.error(`비활성화 실패: ${e.message}`)
      process.exit(1)
    }
  }
  console.log(`엑셀에 없는 사번 ${missing.length}건을 비활성화했습니다.`)
}
