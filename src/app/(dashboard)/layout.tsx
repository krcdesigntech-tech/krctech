export const dynamic = 'force-dynamic'

import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { Sidebar } from '@/components/layout/Sidebar'
import { MobileNav } from '@/components/layout/MobileNav'
import { PageViewTracker } from '@/components/PageViewTracker'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  let role: 'engineer' | 'manager' | 'admin' = 'engineer'
  if (user) {
    const profile = await getCurrentProfile()
    if (profile?.role === 'admin' || profile?.role === 'manager') {
      role = profile.role
    }
  }

  return (
    <div className="min-h-screen bg-surface-soft">
      <PageViewTracker />
      <Sidebar role={role} />
      <div className="md:pl-sidebar pb-20 md:pb-0 print:pl-0 print:pb-0">
        {children}
      </div>
      <MobileNav role={role} />
      <style>{`@media print { aside, nav[aria-label="주 메뉴"] { display: none !important; } }`}</style>
    </div>
  )
}
