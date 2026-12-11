import React, { useEffect, useState } from 'react';
import StoryViewer from './StoryViewer';
import { buildWeeklyStory } from '../../services/weeklyStory';
import { API_URL } from '../../config';

// סיפור השבוע: אחרי שהניקוד של שבוע חושב, בכניסה הבאה נפתחים פעם אחת מסכים
// מתחלפים (StoryViewer) - כמה נקודות קיבלת, ההימור הכי טוב, הפספוס הכי כואב,
// והטבלה של השבוע מול כולם ומול McCannkey. גולי מגיב בכל מסך
// (services/weeklyStory.js).
//
// פעם אחת לכל שבוע לכל משתמש במכשיר. רק לשבוע שחושב בשבוע האחרון, ורק
// אם הימרת בו. לא בזמן הסיור המודרך.

const KEY = (uid, weekId) => `goli_week_v1:${uid}:${weekId}`;
const seen = (uid, weekId) => { try { return localStorage.getItem(KEY(uid, weekId)) === '1'; } catch (e) { return true; } };
const markSeen = (uid, weekId) => { try { localStorage.setItem(KEY(uid, weekId), '1'); } catch (e) { /* אחסון חסום */ } };
const RECENT_MS = 8 * 24 * 3600 * 1000;
// שבוע נגמר: יש בו משחקים, ולכל אחד תוצאה שמורה או שהוא נדחה
export const weekFinished = (matches) => Array.isArray(matches) && matches.length > 0 &&
  matches.every((m) => m.postponed || (m.result && m.result.team1Goals != null && m.result.team2Goals != null));

export default function GoliWeeklySummary({ weeks, user, blocked, onOpenTable }) {
  const [data, setData] = useState(null);
  const uid = user?._id || user?.id;

  useEffect(() => {
    if (blocked || !uid || !Array.isArray(weeks) || data) return undefined;
    const now = Date.now();
    // מועמדים: שבועות שחושב בהם ניקוד לאחרונה ושעוד לא ראית את הסיפור שלהם.
    // הניקוד מחושב אחרי כל משחק, ולכן "חושב ניקוד" לא אומר שהשבוע נגמר -
    // הסיפור נפתח רק כשלכל משחקי השבוע יש תוצאה (או שנדחו)
    const candidates = weeks
      .filter((w) => w && w.scoresCalculatedAt && now - new Date(w.scoresCalculatedAt).getTime() < RECENT_MS && !seen(uid, w._id))
      .sort((a, b) => new Date(b.scoresCalculatedAt) - new Date(a.scoresCalculatedAt))
      .slice(0, 3);
    if (!candidates.length) return undefined;
    let alive = true;
    (async () => {
      for (const week of candidates) {
        try {
          const [mr, br] = await Promise.all([fetch(`${API_URL}/matches/week/${week._id}`), fetch(`${API_URL}/bets/week/${week._id}`)]);
          const matches = mr.ok ? await mr.json() : [];
          if (!alive) return;
          if (!weekFinished(matches)) continue; // השבוע עוד רץ - הסיפור יחכה לסופו
          const bets = br.ok ? await br.json() : [];
          if (!alive) return;
          const s = Array.isArray(bets) ? buildWeeklyStory({ bets, userId: uid, weekName: week.name }) : null;
          if (!s) { markSeen(uid, week._id); continue; }
          // הכותרת העליונה של כל מסך: שם השבוע
          setData({ slides: s.slides.map((sl) => ({ ...sl, kicker: `סיפור השבוע · ${week.name}` })), weekId: week._id, weekName: week.name });
          return;
        } catch (e) { /* ננסה בכניסה הבאה */ }
      }
    })();
    return () => { alive = false; };
  }, [weeks, uid, blocked]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || blocked) return null;
  const close = () => { markSeen(uid, data.weekId); setData(null); };

  return (
    <StoryViewer
      track={{ kind: 'story_view', ref: data.weekName }}
      progress={{ kind: 'story', ref: String(data.weekId) }}
      slides={data.slides}
      onClose={close}
      actionLabel="🏆 לטבלה"
      onAction={() => { close(); if (onOpenTable) onOpenTable(); }}
      labelledBy="goli-week-title"
    />
  );
}
