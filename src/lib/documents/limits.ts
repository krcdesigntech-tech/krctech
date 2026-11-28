/**
 * 문서 업로드 제한 — 수치는 여기 한 곳에서만 관리한다.
 *
 * 공용 자료(shared)  : 관리자 전용, 무기한, 보유 한도 없음.
 * 개인 문서(personal): 올린 본인 질문에만 쓰이고 30일 뒤 자동 삭제. 서버 부하를 막기 위해
 *                      파일 크기·보유 건수·합계 용량·조각 수·동시 처리 수를 제한한다.
 */

import type { DocumentScope, UserRole } from '@/types/database.types'

const MB = 1024 * 1024
const DAY_MS = 24 * 60 * 60 * 1000

export const USER_FILE_LIMIT_BYTES = 20 * MB
export const USER_MAX_DOCS = 10
export const USER_TOTAL_LIMIT_BYTES = 100 * MB
export const USER_RETENTION_DAYS = 30
export const USER_MAX_CHUNKS = 400
export const ADMIN_FILE_LIMIT_BYTES = 100 * MB

/** 업로드·처리 중 상태가 이 시간보다 오래 멈춰 있으면 "진행 중"으로 세지 않는다. */
export const STALE_PROCESSING_MS = 15 * 60 * 1000

export interface UploadPolicy {
  scope: DocumentScope
  maxFileBytes: number
  /** 만료 시각(ISO). 공용 자료는 null. */
  expiresAt: (now?: Date) => string | null
  /** 문서당 조각 상한. null 이면 제한 없음. */
  maxChunks: number | null
}

export interface PersonalUsage {
  /** 보유 중인(만료 전) 개인 문서 수 */
  count: number
  /** 보유 중인 개인 문서 합계 바이트 */
  bytes: number
  /** 지금 업로드·처리 중인 개인 문서 수 */
  processing: number
}

/**
 * 역할과 요청에 따라 업로드 규칙을 정한다.
 * 일반 사용자는 무엇을 요청하든 개인 문서가 된다.
 */
export function resolveUploadPolicy(role: UserRole, requestedScope?: DocumentScope): UploadPolicy {
  const scope: DocumentScope = role === 'admin' ? requestedScope ?? 'shared' : 'personal'

  if (scope === 'shared') {
    return {
      scope,
      maxFileBytes: ADMIN_FILE_LIMIT_BYTES,
      expiresAt: () => null,
      maxChunks: null,
    }
  }

  return {
    scope,
    maxFileBytes: USER_FILE_LIMIT_BYTES,
    expiresAt: (now = new Date()) =>
      new Date(now.getTime() + USER_RETENTION_DAYS * DAY_MS).toISOString(),
    maxChunks: USER_MAX_CHUNKS,
  }
}

function mb(bytes: number): string {
  return `${Math.round(bytes / MB)}MB`
}

export function checkUploadAllowed(
  policy: UploadPolicy,
  fileSizeBytes: number,
  usage: PersonalUsage
): { ok: true } | { ok: false; message: string } {
  if (!(fileSizeBytes > 0)) {
    return { ok: false, message: '빈 파일은 올릴 수 없습니다.' }
  }
  if (fileSizeBytes > policy.maxFileBytes) {
    return {
      ok: false,
      message: `파일 하나는 ${mb(policy.maxFileBytes)}까지 올릴 수 있습니다.`,
    }
  }

  if (policy.scope === 'shared') return { ok: true }

  if (usage.processing > 0) {
    return {
      ok: false,
      message: '아직 처리 중인 문서가 있습니다. 처리가 끝난 뒤 다시 올려 주세요.',
    }
  }
  if (usage.count >= USER_MAX_DOCS) {
    return {
      ok: false,
      message: `내 문서는 ${USER_MAX_DOCS}건까지 보관할 수 있습니다. 쓰지 않는 문서를 지운 뒤 다시 올려 주세요.`,
    }
  }
  if (usage.bytes + fileSizeBytes > USER_TOTAL_LIMIT_BYTES) {
    return {
      ok: false,
      message: `내 문서 합계 용량은 ${mb(USER_TOTAL_LIMIT_BYTES)}까지입니다. 쓰지 않는 문서를 지운 뒤 다시 올려 주세요.`,
    }
  }
  return { ok: true }
}

/** 만료까지 남은 일수(올림). 공용 자료(null)는 null, 이미 지났으면 0 이하. */
export function daysLeft(expiresAt: string | null, now: Date = new Date()): number | null {
  if (!expiresAt) return null
  return Math.ceil((new Date(expiresAt).getTime() - now.getTime()) / DAY_MS)
}

/**
 * 원본을 내려받은 뒤 실제 크기를 확인한다.
 * 업로드 주소를 받을 때의 크기는 브라우저가 알려준 값이라, 작게 신고하고 큰 파일을 올려
 * 합계 한도를 피하는 것을 막는다. 개인 문서는 신고한 크기를 넘으면 거부한다.
 */
export function checkActualSize(
  scope: DocumentScope,
  declaredBytes: number,
  actualBytes: number
): { ok: true } | { ok: false; message: string } {
  const max = scope === 'shared' ? ADMIN_FILE_LIMIT_BYTES : USER_FILE_LIMIT_BYTES
  if (actualBytes > max) {
    return { ok: false, message: `파일 하나는 ${mb(max)}까지 올릴 수 있습니다.` }
  }
  if (scope === 'personal' && actualBytes > declaredBytes) {
    return { ok: false, message: '올린 파일의 크기가 등록한 크기와 다릅니다. 다시 올려 주세요.' }
  }
  return { ok: true }
}
