import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isMissingProjectSchema } from './conditions'

test('없는 테이블만 마이그레이션 필요로 본다', () => {
  assert.equal(isMissingProjectSchema({ code: 'PGRST205', message: "Could not find the table 'public.projects'" }), true)
  assert.equal(
    isMissingProjectSchema({ code: '23514', message: 'new row for relation "projects" violates check constraint' }),
    false
  )
})
