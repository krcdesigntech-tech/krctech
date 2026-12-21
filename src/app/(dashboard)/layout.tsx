export const dynamic = 'force-dynamic'

import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { DashboardShell } from '@/components/layout/DashboardShell'
import { PageViewTracker } from '@/components/PageViewTracker'
import { UserProvider } from '@/components/layout/UserBadge'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser()

  let role: 'engineer' | 'manager' | 'admin' = 'engineer'
  let verified = false
  let companyId: string | null = null
  if (user) {
    const profile = await getCurrentProfile()
    verified = profile?.role === 'admin' || profile?.access_status === 'verified'
    companyId = profile?.company_id ?? null
    if (profile?.role === 'admin' || profile?.role === 'manager') {
      role = profile.role
    }
  }

  return (
    <DashboardShell role={role}>
      <PageViewTracker />
      <UserProvider value={{ signedIn: !!user, verified, companyId }}>{children}</UserProvider>
      <style>{`@media print { aside, nav[aria-label="주 메뉴"] { display: none !important; } }`}</style>
    </DashboardShell>
  )
}
