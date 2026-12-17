import test from 'node:test';
import assert from 'node:assert/strict';
import { answerWithRag } from './rag.js';
import data from './ragData.js';

test('retrieves the matching FAQ for a misspelled hosting-price question', () => {
  const response = answerWithRag('harga hostimg brp?');

  assert.equal(response.intent, 'IN_SCOPE_FAQ');
  assert.match(response.text, /Rp35\.000/);
  assert.ok(response.topics.some((topic) => topic.id === 'FAQ-01'));
});

test('returns a greeting without running FAQ escalation', () => {
  const response = answerWithRag('Halo!');

  assert.equal(response.intent, 'GREETING');
  assert.match(response.text, /selamat datang/i);
});

test('separates out-of-context questions from owner handoffs', () => {
  const unrelated = answerWithRag('Bagaimana cuaca hari ini?');
  const handoff = answerWithRag('Apakah pembayaran pakai PayPal?');

  assert.equal(unrelated.intent, 'OUT_OF_CONTEXT');
  assert.equal(handoff.intent, 'OWNER_HANDOFF');
  assert.equal(handoff.ownerWhatsappLink, 'https://wa.me/6281383601632');
  assert.match(handoff.text, /813-8360-1632/);
});

test('returns domain price details for extension questions', () => {
  const com = answerWithRag('Harga domain .com berapa?');
  const id = answerWithRag('Berapa harga domain .id?');

  assert.equal(com.intent, 'IN_SCOPE_FAQ');
  assert.ok(com.text.includes('Harga tahun pertama:\n1. .com — Rp160.000'));
  assert.ok(com.text.includes('Harga perpanjangan tahun berikutnya:'));
  assert.equal(id.intent, 'IN_SCOPE_FAQ');
  assert.ok(id.text.includes('2. .id — Rp300.000'));
});

test('retrieves the newly added QRIS FAQ rather than escalating it', () => {
  const response = answerWithRag('Bisa bayar pakai QRIS untuk hosting?');

  assert.equal(response.intent, 'IN_SCOPE_FAQ');
  assert.equal(response.source, 'FAQ-17');
  assert.match(response.text, /menyediakan metode pembayaran melalui QRIS/i);
});

test('matches all FAQ and alert labels in the supplied test split', () => {
  for (const item of data.testQuestions) {
    const response = answerWithRag(item.question);
    assert.equal(response.intent, 'IN_SCOPE_FAQ', `Expected FAQ response for: ${item.question}`);
    assert.equal(response.source, item.faqId, `Wrong FAQ for: ${item.question}`);
  }

  for (const item of data.outOfScopeTestQuestions) {
    const response = answerWithRag(item.question);
    const expectedIntent = item.alertId === 'ALERT-02' ? 'OWNER_HANDOFF' : 'OUT_OF_CONTEXT';
    assert.equal(response.intent, expectedIntent, `Wrong alert for: ${item.question}`);
    assert.equal(response.source, item.alertId, `Wrong alert source for: ${item.question}`);
  }
});
