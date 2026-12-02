/**
 * 계정 삭제 (회원 탈퇴) — 서버 전용.
 *
 * 앱 스토어 요건: 앱에서 만든 계정은 앱 안에서 지울 수 있어야 한다.
 * 지우는 것: 로그인 계정, 프로필(사번 연결 포함), 내 사업, 내 문서(원본 파일 포함), AI 질문 기록,
 *           기술사노트 읽음 표시, 본인확인 코드.
 * 남기는 것: 누가 한 것인지 알 수 없게 된 통계성 기록(외래키가 SET NULL 인 활동 기록 등).
 * 사번은 명부에서 연결만 풀린다 — 같은 직원이 나중에 다시 가입해 본인확인을 할 수 있다.
 */
import { createAdminClient } from '@/lib/supabase/admin'
import { deleteR2Object } from '@/lib/r2/client'

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; status: number; message: string }

export async function deleteAccount(userId: string): Promise<DeleteAccountResult> {
  const db = createAdminClient()

  // 마지막 관리자는 지울 수 없다(관리할 사람이 없어진다).
  const { data: me } = await db.from('profiles').select('role').eq('id', userId).maybeSingle()
  if ((me as { role?: string } | null)?.role === 'admin') {
    const { count } = await db
      .from('profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'admin')
      .neq('id', userId)
    if (!count) {
      return {
        ok: false,
        status: 409,
        message: '마지막 관리자 계정은 삭제할 수 없습니다. 다른 관리자를 먼저 지정해 주세요.',
      }
    }
  }

  // 1) 내가 올린 개인 문서의 원본 파일. (행은 계정 삭제와 함께 지워지지만 파일은 따로 지워야 한다)
  //    공용 자료는 기관 자료이므로 남긴다 — 올린 사람 연결만 계정 삭제 때 정리된다.
  const { data: docs } = await db
    .from('documents')
    .select('id, r2_key, scope')
    .eq('user_id', userId)
    .range(0, 4999)
  for (const doc of (docs ?? []) as Array<{ id: string; r2_key: string; scope: string }>) {
    if (doc.scope === 'shared') continue
    try {
      await deleteR2Object(doc.r2_key)
    } catch {
      /* 파일 삭제 실패는 계정 삭제를 막지 않는다 */
    }
  }
  // 공용 자료는 계정과 함께 지워지지 않도록 올린 사람을 남은 관리자에게 넘긴다.
  const shared = ((docs ?? []) as Array<{ id: string; scope: string }>).filter((d) => d.scope === 'shared')
  if (shared.length) {
    const { data: heir } = await db.from('profiles').select('id').eq('role', 'admin').neq('id', userId).limit(1)
    const heirId = (heir as Array<{ id: string }> | null)?.[0]?.id
    if (heirId) {
      const ids = shared.map((d) => d.id)
      await db.from('document_chunks').update({ user_id: heirId }).in('document_id', ids)
      await db.from('documents').update({ user_id: heirId }).in('id', ids)
    }
  }

  // 2) 질문·답변 원문. qa_logs.user_id 는 ON DELETE SET NULL 이라 그대로 두면 내용이 남는다.
  await db.from('qa_logs').delete().eq('user_id', userId)

  // 3) 사번 연결 해제(연결 시각도 지운다). claimed_user_id 는 계정 삭제 때 NULL 이 되지만 미리 정리한다.
  await db
    .from('employee_roster')
    .update({ claimed_user_id: null, claimed_at: null })
    .eq('claimed_user_id', userId)

  // 4) 로그인 계정 삭제 → 프로필·사업·읽음 표시·본인확인 코드 등은 ON DELETE CASCADE 로 함께 지워진다.
  const { error } = await db.auth.admin.deleteUser(userId)
  if (error) {
    return { ok: false, status: 500, message: '계정을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.' }
  }
  return { ok: true }
}
