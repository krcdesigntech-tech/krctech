import { patchCachedBookmark, patchCachedReads } from './outline-cache'

/** 읽음 표시 저장(브라우저). 실패하면 던진다. */
export async function saveNotesRead(bookId: string, anchors: string[], read: boolean): Promise<void> {
  const res = await fetch('/api/notes/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, anchors, read }),
  })
  if (!res.ok) throw new Error('읽음 표시를 저장하지 못했습니다. 다시 시도해 주세요.')
  patchCachedReads(bookId, anchors, read)
}

/** 다시 볼 문제(북마크) 저장(브라우저). 실패하면 던진다. */
export async function saveNoteBookmark(bookId: string, anchor: string, bookmarked: boolean): Promise<void> {
  const res = await fetch('/api/notes/bookmark', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, anchor, bookmarked }),
  })
  if (!res.ok) throw new Error('다시 보기 표시를 저장하지 못했습니다. 다시 시도해 주세요.')
  patchCachedBookmark(bookId, anchor, bookmarked)
}
