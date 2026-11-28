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

export default function GoliWeeklySummary({ weeks, user, blocked, onOpenTable }) {
  const [data, setData] = useState(null);
  const uid = user?._id || user?.id;

  useEffect(() => {
    if (blocked || !uid || !Array.isArray(weeks) || data) return undefined;
    const now = Date.now();
    const week = weeks
      .filter((w) => w && w.scoresCalculatedAt && now - new Date(w.scoresCalculatedAt).getTime() < RECENT_MS)
      .sort((a, b) => new Date(b.scoresCalculatedAt) - new Date(a.scoresCalculatedAt))[0];
    if (!week || seen(uid, week._id)) return undefined;
    let alive = true;
    fetch(`${API_URL}/bets/week/${week._id}`)
      .then((r) => (r.ok ? r.json() : []))
      .then((bets) => {
        if (!alive) return;
        const s = Array.isArray(bets) ? buildWeeklyStory({ bets, userId: uid, weekName: week.name }) : null;
        if (!s) { markSeen(uid, week._id); return; }
        // הכותרת העליונה של כל מסך: שם השבוע
        setData({ slides: s.slides.map((sl) => ({ ...sl, kicker: `סיפור השבוע · ${week.name}` })), weekId: week._id });
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [weeks, uid, blocked]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!data || blocked) return null;
  const close = () => { markSeen(uid, data.weekId); setData(null); };

  return (
    <StoryViewer
      slides={data.slides}
      onClose={close}
      actionLabel="🏆 לטבלה"
      onAction={() => { close(); if (onOpenTable) onOpenTable(); }}
      labelledBy="goli-week-title"
    />
  );
}
