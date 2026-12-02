import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserRole } from '@/lib/supabase/auth'
import { generateUploadPresignedUrl, getR2Key } from '@/lib/r2/client'
import { getFileTypeFromMime, getFileTypeFromExtension } from '@/lib/document-processor'
import { checkUploadAllowed, resolveUploadPolicy } from '@/lib/documents/limits'
import { getPersonalUsage, isMissingScopeSchema } from '@/lib/documents/access'

const schema = z.object({
  filename: z.string().min(1).max(255),
  mimeType: z.string().min(1),
  fileSizeBytes: z.number().positive(),
  category: z
    .enum(['permit', 'standard', 'report', 'drawing', 'specification', 'contract', 'other'])
    .optional(),
  scope: z.enum(['shared', 'personal']).optional(),
  description: z.string().optional(),
  projectCode: z.string().optional(),
  tags: z.array(z.string()).optional(),
})

const SETUP_MESSAGE = '문서 기능을 준비하고 있습니다. 잠시 후 다시 시도해 주세요. (DB 업데이트 필요)'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) {
    return NextResponse.json(
      { error: '잘못된 요청입니다.', details: parsed.error.flatten() },
      { status: 400 }
    )
  }
  const { filename, mimeType, fileSizeBytes, category, scope, description, projectCode, tags } =
    parsed.data

  // 브라우저가 HWPX 등의 MIME 을 비워 보내는 경우가 있어 확장자로도 판별한다.
  const fileType = getFileTypeFromMime(mimeType) ?? getFileTypeFromExtension(filename)
  if (!fileType) {
    return NextResponse.json(
      { error: '지원하지 않는 파일 형식입니다. PDF, DOCX, XLSX, HWPX 파일만 올릴 수 있습니다.' },
      { status: 400 }
    )
  }

  const db = createAdminClient()
  const role = await getUserRole(user.id)
  // 일반 사용자는 무엇을 요청하든 개인 문서(30일)로 저장된다.
  const policy = resolveUploadPolicy(role, scope)

  let usage = { count: 0, bytes: 0, processing: 0 }
  if (policy.scope === 'personal') {
    try {
      usage = await getPersonalUsage(db, user.id)
    } catch (e) {
      const message = (e as Error).message
      return NextResponse.json(
        { error: isMissingScopeSchema({ message }) ? SETUP_MESSAGE : '사용량을 확인하지 못했습니다.' },
        { status: 503 }
      )
    }
  }

  const allowed = checkUploadAllowed(policy, fileSizeBytes, usage)
  if (!allowed.ok) return NextResponse.json({ error: allowed.message }, { status: 400 })

  const documentId = crypto.randomUUID()
  const r2Key = getR2Key(user.id, documentId, filename)
  const documentExpiresAt = policy.expiresAt()

  const { error: dbError } = await db.from('documents').insert({
    id: documentId,
    user_id: user.id,
    name: filename.replace(/\.[^.]+$/, ''),
    original_name: filename,
    category: category ?? 'other',
    status: 'uploading',
    file_type: fileType,
    file_size_bytes: fileSizeBytes,
    r2_key: r2Key,
    scope: policy.scope,
    expires_at: documentExpiresAt,
    description: description || null,
    project_code: projectCode || null,
    tags: tags || [],
  })

  if (dbError) {
    return NextResponse.json(
      { error: isMissingScopeSchema(dbError) ? SETUP_MESSAGE : '문서 등록 중 오류가 발생했습니다.' },
      { status: isMissingScopeSchema(dbError) ? 503 : 500 }
    )
  }

  const uploadUrl = await generateUploadPresignedUrl(r2Key, mimeType, fileSizeBytes)

  return NextResponse.json({
    uploadUrl,
    documentId,
    r2Key,
    scope: policy.scope,
    documentExpiresAt,
    expiresAt: new Date(Date.now() + 900_000).toISOString(),
  })
}
