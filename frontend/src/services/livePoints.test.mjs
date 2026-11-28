import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchPoints, goalLine } from './livePoints.js';

const odds = { homeWin: 1.9, draw: 3.6, awayWin: 4.1 };
test('בול עם יחסים = יחס × 2/3', () => assert.equal(matchPoints({ team1Goals: 2, team2Goals: 1 }, { team1Goals: 2, team2Goals: 1 }, odds), 1.3));
test('כיוון עם יחסים = יחס / 3', () => assert.equal(matchPoints({ team1Goals: 3, team2Goals: 1 }, { team1Goals: 1, team2Goals: 0 }, odds), 0.6));
test('בלי יחסים: 3 / 1 / 0', () => {
  assert.equal(matchPoints({ team1Goals: 1, team2Goals: 1 }, { team1Goals: 1, team2Goals: 1 }), 3);
  assert.equal(matchPoints({ team1Goals: 2, team2Goals: 2 }, { team1Goals: 0, team2Goals: 0 }), 1);
  assert.equal(matchPoints({ team1Goals: 2, team2Goals: 0 }, { team1Goals: 0, team2Goals: 2 }), 0);
});
test('בלי ניחוש - אין ניקוד', () => assert.equal(matchPoints(null, { team1Goals: 1, team2Goals: 0 }), null));
test('גולי: בול חוגג, החמצה עצוב', () => {
  assert.equal(goalLine({ scorer: 'ארסנל', status: 'exact' }).mood, 'celebrate');
  assert.equal(goalLine({ scorer: 'ארסנל', status: 'miss' }).mood, 'sad');
});
