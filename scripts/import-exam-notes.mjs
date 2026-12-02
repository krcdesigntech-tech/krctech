/**
 * 기술사노트 가져오기 (로컬 실행, tsx).
 *
 *   npx tsx scripts/import-exam-notes.mjs [--dry-run] [--skip-figures] [--book=struct]
 *
 * `기술사 학습노트/` 의 강의노트 HTML 을 장·문제 단위로 나눠 exam_note_* 테이블에 넣고,
 * 그림을 Storage 버킷 `exam-notes` 에 올린다. 다시 돌리면 책 단위로 통째로 바꿔 넣는다.
 *
 * 그림: 원본 HTML 은 그림 파일을 상대 경로로만 가리키고 파일은 폴더에 없다.
 *   - 같은 이름의 PDF(또는 figureSource 로 지정한 원본 PDF·HTML 쌍)가 있으면 `pdfimages`(poppler)로
 *     그림을 뽑아, 문서에 나온 차례대로 맞춘다.
 *     (PDF 의 그림 수와 원본 HTML 의 그림 수가 같을 때만. 다르면 그 책의 그림은 올리지 않는다)
 *   - 그림을 올리지 못한 책은 본문에서 그림 자리를 지우고 그림 설명만 남긴다.
 *
 * 필요한 환경 변수: NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */
import { readFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'
import { parseNoteHtml, htmlToText } from '../src/lib/notes/parse.ts'

const DIR = resolve(process.cwd(), '기술사 학습노트')
// 폴더의 "○○기술사 강의노트.html" 을 모두 가져온다. 알려진 책은 고정 id 를 쓰고(주소가 바뀌지 않게),
// 새 책은 파일 이름에서 id 를 만든다.
const KNOWN = {
  '농어업토목기술사 강의노트': { id: 'nong', short: '농어업토목', ord: 1 },
  '수자원개발기술사 강의노트': { id: 'water', short: '수자원개발', ord: 2 },
  '토목시공기술사 강의노트': { id: 'civil', short: '토목시공', ord: 3 },
  '토목구조기술사 강의노트': { id: 'struct', short: '토목구조', ord: 4, figureSource: '토목구조기술사 회별 풀이' },
}
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const skipFigures = args.includes('--skip-figures')
const keepFigures = args.includes('--keep-figures')
const onlyBook = args.find((a) => a.startsWith('--book='))?.slice('--book='.length) ?? null

const BOOKS = readdirSync(DIR)
  .filter((f) => f.normalize('NFC').endsWith('강의노트.html') && !f.startsWith('.'))
  .map((f) => f.normalize('NFC').replace(/\.html$/, ''))
  .map((file, i) => {
    const known = KNOWN[file]
    if (known) return { file, ...known }
    const id = 'b' + Array.from(file).reduce((h, ch) => (h * 31 + ch.codePointAt(0)) >>> 0, 7).toString(36)
    return { file, id, short: file.replace(/기술사\s*강의노트$/, '').trim() || file, ord: 10 + i }
  })
  .filter((b) => !onlyBook || b.id === onlyBook)
  .sort((x, y) => x.ord - y.ord)
const BUCKET = 'exam-notes'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!dryRun && (!url || !key)) {
  console.error('NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 가 필요합니다.')
  process.exit(1)
}
const db = dryRun ? null : createClient(url, key, { auth: { persistSession: false } })

/** 파일 이름의 한글 정규화(NFC/NFD) 차이와 무관하게 폴더에서 찾는다. */
function findFile(name) {
  const hit = readdirSync(DIR).find((f) => f.normalize('NFC') === name.normalize('NFC'))
  return hit ? join(DIR, hit) : null
}

/** PDF 에서 그림을 뽑아 [버퍼…] 로 돌려준다(문서 순서). 실패하면 null. */
function extractPdfImages(pdfPath) {
  const out = mkdtempSync(join(tmpdir(), 'exam-notes-'))
  try {
    execFileSync('pdfimages', ['-png', pdfPath, join(out, 'img')], { stdio: 'ignore' })
    return readdirSync(out)
      .filter((f) => f.endsWith('.png'))
      .sort()
      .map((f) => readFileSync(join(out, f)))
  } catch {
    return null
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

async function uploadFigures(bookId, names, buffers) {
  let done = 0
  for (let i = 0; i < names.length; i += 8) {
    const results = await Promise.all(
      names.slice(i, i + 8).map((name, j) =>
        db.storage.from(BUCKET).upload(`${bookId}/${name}`, buffers[i + j], {
          contentType: 'image/png',
          upsert: true,
          cacheControl: '31536000',
        })
      )
    )
    const failed = results.find((r) => r.error)
    if (failed) throw new Error(`그림 올리기 실패: ${failed.error.message}`)
    done += results.length
  }
  return done
}

for (const book of BOOKS) {
  const htmlPath = findFile(`${book.file}.html`)
  if (!htmlPath) {
    console.log(`[${book.id}] 원본이 없어 건너뜁니다: ${book.file}.html`)
    continue
  }
  const parsed = parseNoteHtml(readFileSync(htmlPath, 'utf8'), book.id)
  const lectures = parsed.chapters.flatMap((c) => c.lectures.map((l) => ({ ...l, chapterNum: c.num })))
  const figureNames = lectures.flatMap((l) => l.figures)

  // ── 그림 ──────────────────────────────────────────────────────────────
  // figureSource 가 있으면 원본 HTML 의 그림 차례와 원본 PDF 를 1:1 로 맞춘 뒤 파일 이름으로 매핑한다
  // (회별 원본을 과목별로 재배치한 강의노트에서도 그림 차례가 정확히 맞도록).
  let figuresReady = keepFigures
  const figBase = book.figureSource ?? book.file
  const pdfPath = findFile(`${figBase}.pdf`)
  if (!keepFigures && !skipFigures && figureNames.length && pdfPath) {
    const srcHtmlPath = book.figureSource ? findFile(`${book.figureSource}.html`) : htmlPath
    const srcFigureNames =
      book.figureSource && srcHtmlPath
        ? parseNoteHtml(readFileSync(srcHtmlPath, 'utf8'), book.id).chapters.flatMap((c) =>
            c.lectures.flatMap((l) => l.figures)
          )
        : figureNames
    const images = extractPdfImages(pdfPath)
    if (!images) {
      console.log(`[${book.id}] pdfimages 를 실행하지 못해 그림을 건너뜁니다.`)
    } else if (images.length !== srcFigureNames.length) {
      console.log(`[${book.id}] PDF 그림 ${images.length}개 ≠ 원본 그림 ${srcFigureNames.length}개 — 차례를 맞출 수 없어 그림을 건너뜁니다.`)
    } else {
      const byName = new Map(srcFigureNames.map((name, idx) => [name, images[idx]]))
      const missing = figureNames.filter((name) => !byName.has(name))
      if (missing.length) {
        console.log(`[${book.id}] 원본 PDF 에 없는 그림 ${missing.length}개(${missing[0]} 등) — 그림을 건너뜁니다.`)
      } else if (dryRun) {
        figuresReady = true
        console.log(`[${book.id}] 그림 ${figureNames.length}개를 올릴 수 있습니다(--dry-run).`)
      } else {
        const uniqueNames = Array.from(new Set(figureNames))
        const n = await uploadFigures(book.id, uniqueNames, uniqueNames.map((name) => byName.get(name)))
        figuresReady = true
        console.log(`[${book.id}] 그림 ${n}개를 올렸습니다.`)
      }
    }
  } else if (!keepFigures && figureNames.length) {
    console.log(`[${book.id}] 그림 원본(PDF)이 없어 그림 ${figureNames.length}개는 설명만 보입니다.`)
  }

  // 그림을 올리지 못한 책은 그림 자리를 지운다(깨진 그림이 보이지 않게). 설명(fcap)은 남는다.
  const rows = lectures.map((l, i) => {
    const html = figuresReady ? l.html : l.html.replace(/<div class="figbody">\s*<img[^>]*>\s*<\/div>/g, '').replace(/<img[^>]*>/g, '')
    return {
      book_id: book.id,
      chapter_num: l.chapterNum,
      ord: i + 1,
      anchor: l.anchor,
      label: l.label,
      title: l.title,
      stars: l.stars,
      exam_refs: l.examRefs,
      html,
      plain: htmlToText(html),
    }
  })

  console.log(`[${book.id}] ${parsed.title}: ${parsed.chapters.length}장, ${rows.length}항목`)
  if (dryRun) continue

  // ── DB (책 단위로 바꿔 넣기) ───────────────────────────────────────────
  const fail = (step, error) => {
    console.error(`[${book.id}] ${step} 실패: ${error.message}`)
    process.exit(1)
  }
  let r = await db.from('exam_note_books').upsert({
    id: book.id,
    title: parsed.title,
    short_title: book.short,
    ord: book.ord,
    lecture_count: rows.length,
    updated_at: new Date().toISOString(),
  })
  if (r.error) fail('책 등록', r.error)
  r = await db.from('exam_note_lectures').delete().eq('book_id', book.id)
  if (r.error) fail('기존 항목 삭제', r.error)
  r = await db.from('exam_note_chapters').delete().eq('book_id', book.id)
  if (r.error) fail('기존 장 삭제', r.error)
  r = await db
    .from('exam_note_chapters')
    .insert(parsed.chapters.map((c) => ({ book_id: book.id, num: c.num, key: c.key, title: c.title })))
  if (r.error) fail('장 넣기', r.error)
  for (let i = 0; i < rows.length; i += 50) {
    r = await db.from('exam_note_lectures').insert(rows.slice(i, i + 50))
    if (r.error) fail(`항목 넣기(${i})`, r.error)
  }
  console.log(`[${book.id}] DB 에 넣었습니다.`)
}
