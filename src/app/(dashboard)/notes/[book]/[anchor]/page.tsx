export const dynamic = 'force-dynamic'

import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { ArrowLeft, ArrowRight, List, MessageSquareText, Star } from 'lucide-react'
import { Header } from '@/components/layout/Header'
import { Button } from '@/components/ui/Button'
import { getCurrentUser } from '@/lib/supabase/auth'
import { ReadToggle } from '@/components/notes/ReadToggle'
import { getNoteLecture, isNoteRead, listNoteBooks } from '@/lib/notes/queries'

export default async function NoteLecturePage({
  params,
}: {
  params: Promise<{ book: string; anchor: string }>
}) {
  const { book: bookId, anchor: rawAnchor } = await params
  const anchor = decodeURIComponent(rawAnchor)
  if (!/^[a-z0-9]{1,16}$/.test(bookId) || !/^[\w-]{1,40}$/.test(anchor)) notFound()

  const user = await getCurrentUser()
  if (!user) redirect('/login')

  const [found, books, initialRead] = await Promise.all([
    getNoteLecture(bookId, anchor),
    listNoteBooks(),
    isNoteRead(user.id, bookId, anchor).catch(() => false),
  ])
  if (!found) notFound()
  const { lecture, prev, next, chapter } = found
  const book = books.find((b) => b.id === bookId)
  const listHref = `/notes?book=${bookId}`
  // 이 문제를 그대로 AI 에게 물어볼 수 있게 질문 화면으로 넘긴다.
  const askHref = `/dashboard?q=${encodeURIComponent(`${lecture.title}에 대해 설명해줘`)}`

  return (
    <div>
      <Header
        title="기술사노트"
        subtitle={[book?.short_title, chapter?.title].filter(Boolean).join(' · ')}
        actions={
          <Link href={listHref}>
            <Button variant="secondary" icon={<List size={16} />}>
              목차
            </Button>
          </Link>
        }
      />
      <article className="max-w-[820px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
        <div className="rounded-card border border-gray-200 bg-white">
          <header className="px-5 sm:px-7 pt-6 pb-5 border-b border-gray-200">
            <p className="flex items-center gap-2 text-sm text-gray-600">
              {lecture.label && <span className="font-semibold">{lecture.label}</span>}
              {lecture.stars > 0 && (
                <span className="inline-flex items-center gap-0.5 text-accent-amber-ink" aria-label={`빈출 ${lecture.stars}단계`}>
                  {Array.from({ length: lecture.stars }, (_, i) => (
                    <Star key={i} size={14} fill="currentColor" aria-hidden="true" />
                  ))}
                </span>
              )}
            </p>
            <h2 className="mt-1.5 text-xl sm:text-2xl font-bold text-gray-900 leading-snug">{lecture.title}</h2>
            {lecture.exam_refs && (
              <p className="mt-3 px-3 py-2 rounded-btn bg-accent-teal-light text-[13px] leading-relaxed text-accent-teal-ink">
                <span className="font-bold">기출</span> {lecture.exam_refs}
              </p>
            )}
          </header>

          {/* 본문은 가져올 때 허용한 태그만 남긴 것이다(src/lib/notes/parse.ts 의 sanitizeNoteHtml). */}
          <div className="note-body px-5 sm:px-7 py-6" dangerouslySetInnerHTML={{ __html: lecture.html }} />

          <div className="px-5 sm:px-7 py-4 border-t border-gray-200 flex flex-col sm:flex-row sm:items-start gap-2.5">
            <ReadToggle key={anchor} bookId={bookId} anchor={anchor} initialRead={initialRead} />
            <Link href={askHref}>
              <Button variant="secondary" icon={<MessageSquareText size={16} />} className="w-full sm:w-auto">
                이 내용을 AI에게 질문하기
              </Button>
            </Link>
          </div>
        </div>

        <nav aria-label="이전·다음" className="mt-4 grid grid-cols-2 gap-3">
          {prev ? (
            <Link
              href={`/notes/${bookId}/${encodeURIComponent(prev.anchor)}`}
              className="flex items-center gap-2 px-4 py-3 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors min-w-0"
            >
              <ArrowLeft size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-xs text-gray-600">이전</span>
                <span className="block text-sm font-medium text-gray-900 truncate">{prev.title}</span>
              </span>
            </Link>
          ) : (
            <span />
          )}
          {next ? (
            <Link
              href={`/notes/${bookId}/${encodeURIComponent(next.anchor)}`}
              className="flex items-center justify-end gap-2 px-4 py-3 rounded-card border border-gray-200 bg-white hover:border-primary-600 transition-colors text-right min-w-0"
            >
              <span className="min-w-0">
                <span className="block text-xs text-gray-600">다음</span>
                <span className="block text-sm font-medium text-gray-900 truncate">{next.title}</span>
              </span>
              <ArrowRight size={16} className="shrink-0 text-gray-500" aria-hidden="true" />
            </Link>
          ) : (
            <span />
          )}
        </nav>
      </article>
    </div>
  )
}
