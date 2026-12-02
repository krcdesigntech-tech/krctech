/** 읽음 표시 저장(브라우저). 실패하면 던진다. */
export async function saveNotesRead(bookId: string, anchors: string[], read: boolean): Promise<void> {
  const res = await fetch('/api/notes/read', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ bookId, anchors, read }),
  })
  if (!res.ok) throw new Error('읽음 표시를 저장하지 못했습니다. 다시 시도해 주세요.')
}
