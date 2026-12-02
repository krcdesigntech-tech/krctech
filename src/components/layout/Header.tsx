import Link from 'next/link'
import { NotebookPen } from 'lucide-react'
import { UserBadge } from './UserBadge'

interface HeaderProps {
  /** 지금 보고 있는 메뉴(화면) 이름 */
  title: string
  subtitle?: string
  rightLabel?: string
  actions?: React.ReactNode
}

/**
 * 화면 머리 — 한 줄에 [노트 아이콘] 기술박사의 농공노트  메뉴 이름 … 사번.
 * 메뉴 이름은 줄을 바꾸지 않고 사이트 이름 바로 옆에 작은 글씨로 둔다.
 * PC 에서는 사이트 이름이 사이드바에 있으므로 머리에는 메뉴 이름만 크게 둔다.
 * 굵기: 사이트 이름 700 · 메뉴 이름 500 · 보조 설명 400.
 * 화면 전용 버튼(actions)이 있으면 좁은 화면에서만 아랫줄로 내려간다.
 */
export function Header({ title, subtitle, rightLabel, actions }: HeaderProps) {
  return (
    <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5 min-h-9">
        <div className="flex items-baseline gap-2 min-w-0 flex-1">
          {/* PC 는 왼쪽 사이드바에 같은 이름이 있으므로 좁은 화면에서만 보인다 */}
          <Link
            href="/dashboard"
            className="md:hidden flex items-center gap-1.5 shrink-0 self-center"
            aria-label="기술박사의 농공노트 첫 화면"
          >
            <span className="w-7 h-7 rounded-lg bg-primary-light flex items-center justify-center" aria-hidden="true">
              <NotebookPen size={16} className="text-primary-700" />
            </span>
            <span className="text-[15px] min-[400px]:text-[17px] font-bold text-gray-900 tracking-tight whitespace-nowrap">
              기술박사의 농공노트
            </span>
          </Link>
          <h1 className="min-w-0 truncate text-xs min-[400px]:text-[13px] font-medium text-primary-700 md:text-xl md:font-bold md:text-gray-900">
            {title}
          </h1>
          {subtitle && subtitle !== '기술박사의 농공노트' && (
            <p className="hidden lg:block text-xs font-normal text-gray-600 truncate min-w-0">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {rightLabel && (
            <span className="hidden xl:inline text-xs font-normal text-gray-600 tracking-wide">{rightLabel}</span>
          )}
          <UserBadge />
        </div>

        {actions && (
          <div className="flex items-center gap-2 shrink-0 basis-full sm:basis-auto justify-end">{actions}</div>
        )}
      </div>
    </header>
  )
}
