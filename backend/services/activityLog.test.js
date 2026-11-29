const test = require('node:test');
const assert = require('node:assert/strict');
const { betDetails, logActivity, logBet, planBet } = require('./activityLog');

test('טקסט הימור: חדש ושינוי', () => {
  const m = { team1: 'ארסנל', team2: "צ'לסי" };
  assert.equal(betDetails(m, null, '2-1'), "ארסנל - צ'לסי: 2-1");
  assert.equal(betDetails(m, '1-1', '2-1'), "ארסנל - צ'לסי: 1-1 ← 2-1");
});

test('בלי חיבור למסד - לא זורק ולא מפיל את הפעולה', async () => {
  await logActivity({ user: { _id: 'x', name: 'a' }, action: 'login' });
  await logBet({ user: { _id: 'x', name: 'a' }, match: {}, prev: null, next: { team1Goals: 1, team2Goals: 0 } });
});

test('הימור חדש / שינוי - רשומה חדשה', () => {
  assert.deepEqual(planBet(null, null, '1-0'), { op: 'create', action: 'bet_new', from: null });
  assert.deepEqual(planBet(null, '1-0', '2-0'), { op: 'create', action: 'bet_change', from: '1-0' });
});

test('לחיצות רצופות על אותו הימור מתאחדות, וה"מ-" המקורי נשמר', () => {
  const recent = { action: 'bet_change', meta: { from: '1-1', to: '2-1' } };
  assert.deepEqual(planBet(recent, '2-1', '3-1'), { op: 'update', from: '1-1' });
  const fresh = { action: 'bet_new', meta: { from: null, to: '1-0' } };
  assert.deepEqual(planBet(fresh, '1-0', '2-0'), { op: 'update', from: null });
});

test('חזר בדיוק למה שהיה - הרשומה נמחקת', () => {
  assert.deepEqual(planBet({ action: 'bet_change', meta: { from: '1-1', to: '2-1' } }, '2-1', '1-1'), { op: 'delete' });
});

test('בלי שינוי - כלום', () => {
  assert.deepEqual(planBet(null, '1-1', '1-1'), { op: 'skip' });
  assert.deepEqual(planBet(null, null, null), { op: 'skip' });
});

test('הגדרות התראות - רק מה שהשתנה', () => {
  const { pushSettingsDiff } = require('./activityLog');
  assert.equal(pushSettingsDiff({ goalAlerts: true, hoursBeforeLock: 2 }, { goalAlerts: false, hoursBeforeLock: 2, soundEnabled: undefined }), 'גולים כובה');
  assert.equal(pushSettingsDiff({ hoursBeforeLock: 2 }, { hoursBeforeLock: 4, exactScoreAlerts: true }), "תזכורת 4 שע' לפני · התראת בול הופעל");
  assert.equal(pushSettingsDiff({ goalAlerts: true }, { goalAlerts: true }), '');
});
