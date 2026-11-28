import { NextResponse } from 'next/server'
import { claudeModelName, claudeText } from '@/lib/llm/anthropic'
import { getFileTypeFromExtension, getFileTypeFromMime, parseDocument } from '@/lib/document-processor'
import { extractJsonObject } from '@/lib/permit-engine/draft'
import {
  focusReportText,
  MAX_EXTRACT_BYTES,
  MAX_EXTRACT_FILES,
  normalizeReportExtraction,
  REPORT_EXTRACTION_SYSTEM,
  reportExtractionUser,
} from '@/lib/projects/extract-report'
import { requireUser } from '@/lib/projects/guard'

export const runtime = 'nodejs'
export const maxDuration = 60

const SIZE_ERROR =
  '한 파일은 4MB 이하로 올려 주세요. 실시설계 전체가 아니라 「사업개요」와 「편입용지조서」만 올려 주세요.'

function collectFiles(form: FormData): File[] {
  const files: File[] = []
  for (const key of ['files', 'file']) {
    for (const value of form.getAll(key)) {
      if (value instanceof File && value.size > 0) files.push(value)
    }
  }
  return files
}

/** POST /api/projects/extract — 사업개요·편입용지조서에서 입력값을 채운다. */
export async function POST(request: Request) {
  const gate = await requireUser()
  if (!gate.user) return gate.response

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return NextResponse.json({ error: '파일을 읽지 못했습니다.' }, { status: 400 })
  }

  const files = collectFiles(form)
  const noteField = form.get('note')
  const note = typeof noteField === 'string' ? noteField.replace(/\s+/g, ' ').trim().slice(0, 4000) : ''
  if (!files.length && note.length < 8) {
    return NextResponse.json(
      { error: '사업개요와 편입용지조서를 올려 주세요. 문서에 없는 내용은 추가 정보에 적어 주세요.' },
      { status: 400 }
    )
  }
  if (files.length > MAX_EXTRACT_FILES) {
    return NextResponse.json(
      { error: '파일은 사업개요와 편입용지조서, 두 개까지입니다.' },
      { status: 400 }
    )
  }

  const parts: string[] = []
  for (const file of files) {
    if (file.size > MAX_EXTRACT_BYTES) {
      return NextResponse.json({ error: SIZE_ERROR }, { status: 413 })
    }
    const fileType = getFileTypeFromExtension(file.name) ?? getFileTypeFromMime(file.type)
    if (!fileType) {
      return NextResponse.json({ error: 'pdf, hwpx, docx, xlsx 파일만 읽을 수 있습니다.' }, { status: 415 })
    }
    try {
      const parsed = await parseDocument(Buffer.from(await file.arrayBuffer()), fileType)
      const label = file.name.replace(/[^\w가-힣. ()-]/g, '').slice(0, 80) || '보고서'
      parts.push(`# ${label}\n${parsed.text}`)
    } catch (error) {
      const message = error instanceof Error ? error.message : '보고서를 읽지 못했습니다.'
      return NextResponse.json({ error: message }, { status: 422 })
    }
  }

  if (note) parts.push(`# 사용자가 보완한 내용\n${note}`)

  const focused = focusReportText(parts.join('\n\n'))
  if (focused.trim().length < 8) {
    return NextResponse.json(
      { error: '문서에서 글자를 거의 읽지 못했습니다. 사업개요와 편입용지조서를 다시 올리거나, 없는 내용은 추가 정보에 적어 주세요.' },
      { status: 422 }
    )
  }

  try {
    const raw = await claudeText(
      [
        { role: 'system', content: REPORT_EXTRACTION_SYSTEM },
        { role: 'user', content: reportExtractionUser(focused) },
      ],
      4096
    )
    const extraction = normalizeReportExtraction(extractJsonObject(raw), focused)
    return NextResponse.json({ ...extraction, model: claudeModelName() })
  } catch (error) {
    const message = error instanceof Error ? error.message : '보고서를 해석하지 못했습니다.'
    const status = /키가 없습니다/.test(message) ? 503 : /JSON|객체가 아닙니다/.test(message) ? 422 : 502
    return NextResponse.json({ error: message }, { status })
  }
}
