import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { listFacilitiesAll, listFacilityTypes } from '@/lib/guidelines/queries'

/** 시설 목록 CSV (화면과 같은 조건). 엑셀에서 한글이 깨지지 않게 BOM 을 붙인다 */
export async function GET(request: NextRequest) {
  const db = await createClient()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: '인증이 필요합니다.' }, { status: 401 })

  const sp = request.nextUrl.searchParams
  const types = await listFacilityTypes(db)
  const type = types.find((t) => t.key === sp.get('type')) ?? types[0]
  if (!type) return NextResponse.json({ error: '시설정보가 없습니다.' }, { status: 404 })

  const rows = await listFacilitiesAll(db, {
    type: type.key,
    sido: sp.get('sido') ?? '',
    sgg: sp.get('sgg') ?? '',
    q: (sp.get('q') ?? '').slice(0, 50),
  })

  const cell = (v: unknown) => {
    const s = v == null ? '' : String(v)
    // 수식으로 읽히는 첫 글자(=+-@)는 앞에 ' 를 붙인다 (CSV 수식 주입 방지)
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const head = [
    '시설코드', '시설명', '종류', '세부', '주소', '시도', '시군구', '준공', '수원 구분', '관리 지사', '연락처',
    ...type.columns.map(([l, u]) => (u ? `${l}(${u})` : l)),
  ]
  const lines = [head.map(cell).join(',')]
  for (const f of rows) {
    lines.push(
      [
        f.code, f.name, f.type_key, f.sub_kind, f.addr, f.sido, f.sgg, f.completed_year, f.source_kind, f.branch, f.tel,
        ...type.columns.map(([l]) => f.specs[l]?.v ?? ''),
      ]
        .map(cell)
        .join(',')
    )
  }
  const name = [type.key, sp.get('sido'), sp.get('sgg')].filter(Boolean).join('_')
  return new Response('﻿' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(`시설제원_${name}.csv`)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}
