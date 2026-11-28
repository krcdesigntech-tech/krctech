import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isHfCreditsError } from './hf-embeddings'

test('Inference Providers 크레딧 오류만 폴백 대상으로 본다', () => {
  assert.equal(
    isHfCreditsError(
      new Error(
        'Purchase pre-paid credits to continue using Inference Providers. Alternatively, subscribe to PRO to get monthly included credits.'
      )
    ),
    true
  )
  assert.equal(isHfCreditsError({ status: 402, message: 'payment required' }), true)
  assert.equal(isHfCreditsError(new Error('HF 임베딩 요청 타임아웃(30000ms)')), false)
})
