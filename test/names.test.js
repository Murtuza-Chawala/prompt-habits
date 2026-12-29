import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toName } from '../src/names.js';

test('non-Latin prompts have distinct, deterministic ASCII command identifiers', () => {
  const prompts = ['запусти тесты', 'создай отчёт', '测试功能', 'اكتب تقريرًا', 'नमस्ते दुनिया'];
  const ids = prompts.map((text) => toName(text));
  assert.equal(new Set(ids).size, prompts.length);
  for (const id of ids) assert.match(id, /^prompt-[a-f0-9]{12}$/);
  const taken = new Set();
  assert.deepEqual([...prompts].reverse().map((text) => toName(text, taken)), [...ids].reverse());
  assert.equal(toName(prompts[0], taken), ids[0] + '-2');
});

test('canonical Unicode spellings use the same identifier', () => {
  const text = 'создай отчёт';
  assert.equal(toName(text), toName(text.normalize('NFD')));
});

test('existing Latin and punctuation names retain their behaviour', () => {
  assert.equal(toName('Testleri çalıştır ve düzelt'), 'testleri-calistir-ve-duzelt');
  assert.equal(toName('Review PR 12'), 'review-pr-12');
  assert.equal(toName('!!!'), 'prompt');
  const taken = new Set();
  assert.equal(toName('Review PR 12', taken), 'review-pr-12');
  assert.equal(toName('Review PR 12', taken), 'review-pr-12-2');
});
