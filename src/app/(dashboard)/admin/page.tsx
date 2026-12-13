export const dynamic = 'force-dynamic'

import { createServiceClient } from '@/lib/supabase/server'
import { AdminOverview, type SyncState } from '@/components/admin/AdminOverview'
import { loadOverview, requireAdminPage } from '@/lib/admin/activity'

export default async function AdminPage() {
  await requireAdminPage()
  const [o, sync] = await Promise.all([loadOverview(), getGuidelineSync()])
  return <AdminOverview o={o} sync={sync} />
}

async function getGuidelineSync() {
  try {
    const { data } = await (await createServiceClient())
      .from('reference_sync_state')
      .select('source, version, synced_at, stats')
    return (data ?? []) as SyncState[]
  } catch {
    return []
  }
}
