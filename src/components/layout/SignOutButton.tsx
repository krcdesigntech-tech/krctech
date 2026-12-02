'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { LogOut } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { createClient } from '@/lib/supabase/client'

export function SignOutButton() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)

  async function signOut() {
    setBusy(true)
    await createClient().auth.signOut()
    router.push('/login')
  }

  return (
    <Button variant="secondary" className="w-full" loading={busy} onClick={signOut} icon={<LogOut size={16} />}>
      로그아웃
    </Button>
  )
}
