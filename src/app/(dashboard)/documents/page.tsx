export const dynamic = 'force-dynamic'

import { redirect } from 'next/navigation'
import { getCurrentUser, getCurrentProfile } from '@/lib/supabase/auth'
import { DocumentsTabs, type DocumentsTab } from '@/components/documents/DocumentsTabs'

const TABS: DocumentsTab[] = ['shared', 'mine', 'laws']

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const profile = await getCurrentProfile()
  const { tab } = await searchParams
  const initialTab = TABS.includes(tab as DocumentsTab) ? (tab as DocumentsTab) : 'shared'

  return <DocumentsTabs isAdmin={profile?.role === 'admin'} initialTab={initialTab} />
}
