import { NextRequest } from 'next/server'
import { handleVerifyRequest } from '@/lib/auth/verify-request'
import { confirmEmployeeCode } from '@/lib/auth/verify-service'

export const maxDuration = 30

/** POST /api/auth/verify-employee/confirm { code } — 코드를 확인하고 본인확인을 마친다. */
export async function POST(request: NextRequest) {
  return handleVerifyRequest(request, (db, profile, body, ip) =>
    confirmEmployeeCode(db, profile, body.code, ip)
  )
}
