import { NextRequest } from 'next/server'
import { handleVerifyRequest } from '@/lib/auth/verify-request'
import { requestEmployeeCode } from '@/lib/auth/verify-service'

export const maxDuration = 30

/** POST /api/auth/verify-employee { emailId } — @ekr.or.kr 앞 아이디로 본인확인 코드를 보낸다. */
export async function POST(request: NextRequest) {
  return handleVerifyRequest(request, (db, profile, body, ip) =>
    requestEmployeeCode(db, profile, body.emailId ?? body.companyId, ip)
  )
}
