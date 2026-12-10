const test = require('node:test');
const assert = require('node:assert/strict');
const { planAlerts, alertText, namesLine } = require('./managerAlert');

const H = 3600e3;
const now = Date.UTC(2026, 11, 12, 15);
const week = { name: 'מחזור 6', lockTime: new Date(now + 2 * H), managerAlertsSent: [] };
const mgr = (id, ps = {}) => ({ _id: id, pushSettings: ps });
const pending = [{ name: 'טל' }, { name: 'יואב' }];

test('alert inside the window, once per manager and deadline', () => {
  const data = { pending, complete: [{}] };
  const plan = planAlerts({ week, data, managers: [mgr('a'), mgr('b', { managerAlertHours: 1 })], now });
  assert.equal(plan.length, 1); // b asked for 1 hour, it is 2 hours away
  assert.equal(plan[0].kind, 'missing');
  const again = planAlerts({ week: { ...week, managerAlertsSent: [plan[0].key] }, data, managers: [mgr('a')], now });
  assert.equal(again.length, 0);
});

test('turned off, or everyone bet without the opt-in - nothing', () => {
  assert.equal(planAlerts({ week, data: { pending, complete: [] }, managers: [mgr('a', { managerAlerts: false })], now }).length, 0);
  assert.equal(planAlerts({ week, data: { pending: [], complete: [{}] }, managers: [mgr('a')], now }).length, 0);
});

test('everyone bet with the opt-in - one "all" alert, even before the window', () => {
  const far = { ...week, lockTime: new Date(now + 30 * H) };
  const plan = planAlerts({ week: far, data: { pending: [], complete: [{}] }, managers: [mgr('a', { managerAllBetAlert: true })], now });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].kind, 'all');
});

test('per-match lock uses the next match deadline', () => {
  const plan = planAlerts({ week: { ...week, lockTime: new Date(now + 50 * H) }, data: { pending, complete: [], slot: { at: now + H } }, managers: [mgr('a')], now });
  assert.equal(plan[0].deadline, now + H);
});

test('texts', () => {
  assert.equal(namesLine(['א', 'ב', 'ג', 'ד', 'ה']), 'א, ב, ג ועוד 2');
  const t = alertText({ week, pending: ['טל', 'יואב'], msLeft: 2 * H, perMatch: false });
  assert.equal(t.title, '👀 2 שחקנים עוד לא הימרו');
  assert.equal(t.body, 'מחזור 6 ננעל בעוד שעתיים: טל, יואב');
  assert.equal(alertText({ week, pending: ['טל'], msLeft: H, perMatch: true }).title, '👀 חסר הימור של טל');
});
