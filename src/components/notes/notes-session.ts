/**
 * 기술사노트 브라우저 학습 상태(열린 장 · 필터 · 스크롤 위치 · 마지막 본 항목 · 글자 크기).
 * 목차 ↔ 항목 상세 사이를 오갈 때 보던 위치와 장이 초기화되지 않도록 유지한다.
 */

export type NoteFilter = 'all' | 'unread' | 'bookmark' | 'star'
export type NoteFontSize = 'sm' | 'md' | 'lg'

export interface BookUiState {
  openChapters: number[] | null
  filter: NoteFilter
  scrollY: number
  titleQuery: string
}

export interface LastVisitedNote {
  anchor: string
  label: string
  title: string
  chapterNum: number
}

const UI_PREFIX = 'krctech:notes:ui:'
const LAST_PREFIX = 'krctech:notes:last:'
const FONT_KEY = 'krctech:notes:font'

export function loadBookUiState(bookId: string): BookUiState {
  const fallback: BookUiState = { openChapters: null, filter: 'all', scrollY: 0, titleQuery: '' }
  if (typeof window === 'undefined') return fallback
  try {
    const raw = window.sessionStorage.getItem(UI_PREFIX + bookId)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<BookUiState>
    return {
      openChapters: Array.isArray(parsed.openChapters) ? parsed.openChapters : null,
      filter:
        parsed.filter === 'unread' || parsed.filter === 'bookmark' || parsed.filter === 'star'
          ? parsed.filter
          : 'all',
      scrollY: typeof parsed.scrollY === 'number' && parsed.scrollY >= 0 ? parsed.scrollY : 0,
      titleQuery: typeof parsed.titleQuery === 'string' ? parsed.titleQuery : '',
    }
  } catch {
    return fallback
  }
}

export function saveBookUiState(bookId: string, patch: Partial<BookUiState>) {
  if (typeof window === 'undefined') return
  try {
    const current = loadBookUiState(bookId)
    window.sessionStorage.setItem(UI_PREFIX + bookId, JSON.stringify({ ...current, ...patch }))
  } catch {
    // 개인정보 보호 모드 등 저장 불가 환경 무시
  }
}

export function loadLastVisited(bookId: string): LastVisitedNote | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(LAST_PREFIX + bookId)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LastVisitedNote>
    if (!parsed.anchor || !parsed.title || typeof parsed.chapterNum !== 'number') return null
    return {
      anchor: parsed.anchor,
      label: parsed.label ?? '',
      title: parsed.title,
      chapterNum: parsed.chapterNum,
    }
  } catch {
    return null
  }
}

export function saveLastVisited(bookId: string, item: LastVisitedNote) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LAST_PREFIX + bookId, JSON.stringify(item))
    // 본문에서 다음 장으로 넘어갔을 때 목차로 돌아오면 그 장이 열려 있도록 반영한다.
    const ui = loadBookUiState(bookId)
    const set = new Set(ui.openChapters ?? [])
    set.add(item.chapterNum)
    saveBookUiState(bookId, { openChapters: Array.from(set) })
  } catch {
    // ignore
  }
}

export function loadFontSize(): NoteFontSize {
  if (typeof window === 'undefined') return 'md'
  try {
    const v = window.localStorage.getItem(FONT_KEY)
    return v === 'sm' || v === 'lg' ? v : 'md'
  } catch {
    return 'md'
  }
}

export function saveFontSize(size: NoteFontSize) {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(FONT_KEY, size)
  } catch {
    // ignore
  }
}
