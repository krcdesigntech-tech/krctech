/** 자료(테이블)가 없을 때 안내 */
export function SetupNotice({ message }: { message: string }) {
  return (
    <div className="max-w-[720px] mx-auto px-4 sm:px-6 py-10">
      <div className="rounded-card border border-amber-300 bg-amber-50 px-5 py-4 text-sm text-gray-800">
        <p className="font-semibold">실무요령 자료를 불러오지 못했습니다.</p>
        <p className="mt-1 text-gray-700">{message}</p>
        <p className="mt-2 text-gray-600">
          관리자: 마이그레이션 00026·00027 적용 후 <code>npm run ingest:guidelines</code> 를 실행하세요.
        </p>
      </div>
    </div>
  )
}
