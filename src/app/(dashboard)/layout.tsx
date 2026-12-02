export const dynamic = 'force-dynamic'

import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { PageViewTracker } from '@/components/PageViewTracker'
import { UserProvider } from '@/components/layout/UserBadge'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  let role: 'engineer' | 'manager' | 'admin' = 'engineer'
  let employeeNumber: string | null = null
  if (user) {
    const profile = await getCurrentProfile()
    employeeNumber = profile?.employee_number ?? null
    if (profile?.role === 'admin' || profile?.role === 'manager') {
      role = profile.role
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <PageViewTracker />
      <Sidebar role={role} />
      <div className="md:pl-sidebar pb-20 md:pb-0 print:pl-0 print:pb-0">
        {/* 화면 머리(Header) 오른쪽 위에 사번을 보이기 위한 값 */}
        <UserProvider value={{ employeeNumber }}>{children}</UserProvider>
      </div>
      <MobileNav />
      <style>{`@media print { aside, nav[aria-label="주 메뉴"] { display: none !important; } }`}</style>
    </div>
  )
}
