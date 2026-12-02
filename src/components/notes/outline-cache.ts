import type { NoteChapterRow, NoteLectureItem } from '@/lib/notes/queries'

export interface CachedBookOutline {
  chapters: NoteChapterRow[]
  lectures: NoteLectureItem[]
  readAnchors: string[]
  bookmarkedAnchors: string[]
}

const cache = new Map<string, CachedBookOutline>()
const inflight = new Map<string, Promise<CachedBookOutline>>()
/** 이 브라우저 세션에서 방금 바꾼 읽음·북마크 상태 — 라우터 캐시가 옛 서버 응답을 재생해도 덮어쓰이지 않게 보존한다. */
const localReadOverrides = new Map<string, Map<string, boolean>>()
const localBookmarkOverrides = new Map<string, Map<string, boolean>>()

function applyOverrides(map: Map<string, Map<string, boolean>>, bookId: string, anchors: string[]): string[] {
  const overrides = map.get(bookId)
  if (!overrides || overrides.size === 0) return anchors
  const set = new Set(anchors)
  overrides.forEach((flag, anchor) => {
    if (flag) set.add(anchor)
    else set.delete(anchor)
  })
  return Array.from(set)
}

export function getCachedOutline(bookId: string): CachedBookOutline | undefined {
  return cache.get(bookId)
}

/** 서버에서 내려온 초기 목차로 캐시를 채운다(로컬에서 방금 바꾼 읽음·북마크 상태는 유지). */
export function seedOutlineCache(bookId: string, entry: CachedBookOutline): CachedBookOutline {
  const merged: CachedBookOutline = {
    ...entry,
    readAnchors: applyOverrides(localReadOverrides, bookId, entry.readAnchors),
    bookmarkedAnchors: applyOverrides(localBookmarkOverrides, bookId, entry.bookmarkedAnchors),
  }
  cache.set(bookId, merged)
  return merged
}

/** 읽음 표시가 바뀔 때(목차·본문 어느 쪽이든) 캐시에도 즉시 반영한다. */
export function patchCachedReads(bookId: string, anchors: string[], read: boolean) {
  let overrides = localReadOverrides.get(bookId)
  if (!overrides) {
    overrides = new Map()
    localReadOverrides.set(bookId, overrides)
  }
  for (const a of anchors) overrides.set(a, read)

  const entry = cache.get(bookId)
  if (!entry) return
  cache.set(bookId, { ...entry, readAnchors: applyOverrides(localReadOverrides, bookId, entry.readAnchors) })
}

/** 다시 볼 문제(북마크)가 바뀔 때 캐시에도 즉시 반영한다. */
export function patchCachedBookmark(bookId: string, anchor: string, bookmarked: boolean) {
  let overrides = localBookmarkOverrides.get(bookId)
  if (!overrides) {
    overrides = new Map()
    localBookmarkOverrides.set(bookId, overrides)
  }
  overrides.set(anchor, bookmarked)

  const entry = cache.get(bookId)
  if (!entry) return
  cache.set(bookId, {
    ...entry,
    bookmarkedAnchors: applyOverrides(localBookmarkOverrides, bookId, entry.bookmarkedAnchors),
  })
}

/** 목차를 가져와 메모리에 둔다. 이미 가져오는 중이면 같은 요청을 함께 기다린다. */
export function fetchBookOutline(bookId: string): Promise<CachedBookOutline> {
  const hit = cache.get(bookId)
  if (hit) return Promise.resolve(hit)
  const pending = inflight.get(bookId)
  if (pending) return pending

  const req = fetch(`/api/notes/outline?book=${encodeURIComponent(bookId)}`)
    .then(async (res) => {
      if (!res.ok) throw new Error('목차를 불러오지 못했습니다.')
      const raw = (await res.json()) as Partial<CachedBookOutline>
      return seedOutlineCache(bookId, {
        chapters: raw.chapters ?? [],
        lectures: raw.lectures ?? [],
        readAnchors: raw.readAnchors ?? [],
        bookmarkedAnchors: raw.bookmarkedAnchors ?? [],
      })
    })
    .finally(() => {
      inflight.delete(bookId)
    })

  inflight.set(bookId, req)
  return req
}
