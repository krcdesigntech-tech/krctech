import { test } from 'node:test'
import assert from 'node:assert/strict'
import { claudeModelName } from './anthropic'

test('Claude 모델은 환경 변수와 상관없이 Sonnet 5.6 이다', () => {
  const previous = process.env.CLAUDE_MODEL
  process.env.CLAUDE_MODEL = 'claude-opus-4-1'
  try {
    assert.equal(claudeModelName(), 'claude-sonnet-5-6')
  } finally {
    if (previous == null) delete process.env.CLAUDE_MODEL
    else process.env.CLAUDE_MODEL = previous
  }
})
