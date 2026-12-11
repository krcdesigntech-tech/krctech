#!/usr/bin/env node
/**
 * chkomi/testpool 의 2025·2026년 3급 승진시험 사전공개문제(8과목, 1,085문항)를
 * public.exam4_questions 테이블에 이식한다.
 *
 * 사용법:
 *   node scripts/import-exam4-testpool.mjs --dir /path/to/testpool --sql-out /tmp/exam4-seed.sql
 *   supabase db query --linked -f /tmp/exam4-seed.sql
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const SUBJECTS = [
  { id: 'nongchon', name: '농어촌정비법', order: 1 },
  { id: 'gongun', name: '공공기관운영법', order: 2 },
  { id: 'gongsa', name: '한국농어촌공사법', order: 3 },
  { id: 'jikje', name: '직제규정', order: 4 },
  { id: 'chwip', name: '취업규칙', order: 5 },
  { id: 'insa', name: '인사규정', order: 6 },
  { id: 'haengdong', name: '행동강령', order: 7 },
  { id: 'hoegye', name: '회계기준', order: 8 },
]

const YEARS = [2025, 2026]

function parseArgs(argv) {
  const args = {}
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--dir') args.dir = argv[++i]
    else if (argv[i] === '--sql-out') args.sqlOut = argv[++i]
    else if (argv[i] === '--chunk-dir') args.chunkDir = argv[++i]
  }
  return args
}

function extractLawUrl(item) {
  const candidates = []
  if (typeof item.url === 'string') candidates.push(item.url)
  if (Array.isArray(item.urls)) {
    for (const u of item.urls) {
      if (typeof u === 'string') candidates.push(u)
    }
  }
  for (const raw of candidates) {
    const trimmed = raw.trim()
    if (/^https?:\/\//i.test(trimmed)) return trimmed
  }
  return null
}

function loadDataset(filePath) {
  const src = readFileSync(filePath, 'utf8')
  const stripped = src.replace(/document\.addEventListener[\s\S]*$/m, '')
  const fn = new Function(`${stripped}\nreturn typeof quizData !== 'undefined' ? quizData : [];`)
  const data = fn()
  if (!Array.isArray(data)) throw new Error(`quizData 배열을 읽지 못했습니다: ${filePath}`)
  return data
}

function sqlStr(v) {
  if (v === null || v === undefined) return 'NULL'
  return `'${String(v).replace(/'/g, "''")}'`
}

const { dir, sqlOut, chunkDir } = parseArgs(process.argv)
if (!dir) {
  console.error('사용법: node scripts/import-exam4-testpool.mjs --dir <testpool경로> [--sql-out <파일> | --chunk-dir <폴더>]')
  process.exit(1)
}

const rows = []
for (const year of YEARS) {
  for (const subj of SUBJECTS) {
    const file = join(dir, `${year}-${subj.id}.js`)
    const data = loadDataset(file)
    data.forEach((item, idx) => {
      const qNum = Number(item.questionNumber) || idx + 1
      const correct = String(item.correct ?? '').trim().toLowerCase()
      if (!['a', 'b', 'c', 'd'].includes(correct)) {
        throw new Error(`유효하지 않은 정답(${correct}): ${year}-${subj.id}#${qNum}`)
      }
      const id = `${year}-${subj.id}-${String(idx + 1).padStart(3, '0')}`
      rows.push({
        id,
        exam_year: year,
        subject_id: subj.id,
        subject_name: subj.name,
        subject_order: subj.order,
        question_num: qNum,
        question: String(item.question ?? '').trim(),
        choice_a: String(item.a ?? '').trim(),
        choice_b: String(item.b ?? '').trim(),
        choice_c: String(item.c ?? '').trim(),
        choice_d: String(item.d ?? '').trim(),
        correct,
        explanation: String(item.explanation ?? '').trim(),
        law_url: extractLawUrl(item),
      })
    })
  }
}

console.log(`파싱 완료: 총 ${rows.length}문항 (2025년 ${rows.filter((r) => r.exam_year === 2025).length} / 2026년 ${rows.filter((r) => r.exam_year === 2026).length})`)

function buildUpsertSql(slice) {
  const values = slice
    .map(
      (r) =>
        `(${[
          sqlStr(r.id),
          r.exam_year,
          sqlStr(r.subject_id),
          sqlStr(r.subject_name),
          r.subject_order,
          r.question_num,
          sqlStr(r.question),
          sqlStr(r.choice_a),
          sqlStr(r.choice_b),
          sqlStr(r.choice_c),
          sqlStr(r.choice_d),
          sqlStr(r.correct),
          sqlStr(r.explanation),
          sqlStr(r.law_url),
        ].join(', ')})`
    )
    .join(',\n')
  return `INSERT INTO public.exam4_questions (id, exam_year, subject_id, subject_name, subject_order, question_num, question, choice_a, choice_b, choice_c, choice_d, correct, explanation, law_url)
VALUES
${values}
ON CONFLICT (id) DO UPDATE SET
  exam_year     = EXCLUDED.exam_year,
  subject_id    = EXCLUDED.subject_id,
  subject_name  = EXCLUDED.subject_name,
  subject_order = EXCLUDED.subject_order,
  question_num  = EXCLUDED.question_num,
  question      = EXCLUDED.question,
  choice_a      = EXCLUDED.choice_a,
  choice_b      = EXCLUDED.choice_b,
  choice_c      = EXCLUDED.choice_c,
  choice_d      = EXCLUDED.choice_d,
  correct       = EXCLUDED.correct,
  explanation   = EXCLUDED.explanation,
  law_url       = EXCLUDED.law_url;`
}

if (chunkDir) {
  mkdirSync(chunkDir, { recursive: true })
  const BATCH = 60
  let fileIdx = 0
  for (let i = 0; i < rows.length; i += BATCH) {
    fileIdx++
    const outPath = join(chunkDir, `chunk-${String(fileIdx).padStart(2, '0')}.sql`)
    writeFileSync(outPath, buildUpsertSql(rows.slice(i, i + BATCH)), 'utf8')
  }
  console.log(`분할 SQL ${fileIdx}개 생성 완료: ${chunkDir}`)
}

if (sqlOut) {
  const chunks = ['BEGIN;']
  const BATCH = 100
  for (let i = 0; i < rows.length; i += BATCH) {
    chunks.push(buildUpsertSql(rows.slice(i, i + BATCH)))
  }
  chunks.push('COMMIT;')
  writeFileSync(sqlOut, chunks.join('\n\n'), 'utf8')
  console.log(`SQL 생성 완료: ${sqlOut}`)
}
