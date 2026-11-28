import { Header } from '@/components/layout/Header'
import { GuidelinesNav } from '@/components/guidelines/GuidelinesNav'

export default function GuidelinesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <Header title="조사설계실무요령" subtitle="한국농어촌공사 조사설계실무요령 7개 편 · 농업기반시설 시설정보" />
      <GuidelinesNav />
      {children}
    </div>
  )
}
