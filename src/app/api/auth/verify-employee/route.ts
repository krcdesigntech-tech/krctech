import { NextRequest } from 'next/server'
import { handleVerifyRequest } from '@/lib/auth/verify-request'
import { requestEmployeeCode } from '@/lib/auth/verify-service'

export const maxDuration = 30

/** POST /api/auth/verify-employee { employeeNumber } — 사번의 회사 메일로 코드를 보낸다. */
export async function POST(request: NextRequest) {
  return handleVerifyRequest(request, (db, profile, body, ip) =>
    requestEmployeeCode(db, profile, body.employeeNumber, ip)
  )
}
