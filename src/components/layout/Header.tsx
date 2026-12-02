import { UserBadge } from './UserBadge'

interface HeaderProps {
  title: string
  subtitle?: string
  rightLabel?: string
  actions?: React.ReactNode
}

/**
 * 화면 머리. 첫 줄 오른쪽에 로그인한 사용자의 사번이 나온다(UserBadge).
 * 굵기: 화면 제목 700, 보조 줄 400.
 */
export function Header({ title, subtitle, rightLabel, actions }: HeaderProps) {
  return (
    <header className="bg-white border-b border-gray-200 px-4 sm:px-6 py-3.5">
      <div className="flex items-center justify-between gap-3 mb-1 min-h-7">
        <p className="text-xs font-normal text-gray-600 truncate">{subtitle}</p>
        <div className="flex items-center gap-3 shrink-0 ml-auto">
          {rightLabel && (
            <span className="hidden sm:inline text-xs font-normal text-gray-600 tracking-wide">{rightLabel}</span>
          )}
          <UserBadge />
        </div>
      </div>
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-gray-900 leading-snug">{title}</h1>
        {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
      </div>
    </header>
  )
}
