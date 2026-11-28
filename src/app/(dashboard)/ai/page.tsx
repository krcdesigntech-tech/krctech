import { redirect } from 'next/navigation'

// 질문 입구는 첫 화면(AI 질문) 하나로 통합했다.
export default function Page() {
  redirect('/dashboard')
}
