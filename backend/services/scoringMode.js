// איך נספר משחק שהגיע להארכה, לפי הליגה הפרטית של השבוע (PrivateLeague.scoringMode):
// '90' (ברירת המחדל) - התוצאה בסוף 90 הדקות כולל תוספת הזמן; 'full' - התוצאה
// בסוף ההארכה. פנדלים לא נספרים אף פעם.
const cache = new Map(); // weekId -> { mode, at }

const modeOfWeek = async (weekId) => {
  if (!weekId) return '90';
  const k = String(weekId);
  const hit = cache.get(k);
  if (hit && Date.now() - hit.at < 2 * 60e3) return hit.mode;
  const Week = require('../models/Week');
  const PrivateLeague = require('../models/PrivateLeague');
  const w = await Week.findById(weekId, 'privateLeagueId').lean();
  const lg = w?.privateLeagueId ? await PrivateLeague.findById(w.privateLeagueId, 'scoringMode').lean() : null;
  const mode = lg?.scoringMode === 'full' ? 'full' : '90';
  cache.set(k, { mode, at: Date.now() });
  return mode;
};
const forget = () => cache.clear();

// התוצאה שנכנסת לניקוד מתוך תוצאת הספק ({ team1Goals, team2Goals } = 90 דקות,
// finalScore = אחרי הארכה אם הייתה)
const scoringResult = (result, mode) => {
  const out = { team1Goals: result.team1Goals, team2Goals: result.team2Goals };
  if (result.finalScore) out.finalScore = result.finalScore;
  if (result.check90 && mode !== 'full') out.check90 = true;
  const fs = result.finalScore;
  if (mode === 'full' && fs && fs.team1Goals != null && fs.team2Goals != null) {
    out.regulation = { team1Goals: result.team1Goals, team2Goals: result.team2Goals };
    out.team1Goals = fs.team1Goals;
    out.team2Goals = fs.team2Goals;
  }
  return out;
};

// הארכה לפי מה ש-365 מדווח בזמן אמת: טקסט הסטטוס ("הארכה", "Extra Time",
// "הפסקה לפני הארכה", פנדלים), או דקה מעל 90 בלי "+" (בתוספת הזמן זה "90+3'")
const ET_TEXT = /הארכה|extra|\bET\b|AET|פנדל|penalt/i;
const isExtraTime = (statusText, minute) => {
  if (ET_TEXT.test(String(statusText || ''))) return true;
  const m = /^(\d+)(\+)?/.exec(String(minute || '').trim());
  return !!m && !m[2] && Number(m[1]) > 90;
};

// גול "מאוחר" לדרמה: במצב 90 - רק תוספת הזמן של המחצית השנייה (לא בהארכה).
// במצב מלא - גם הדקות האחרונות של ההארכה (118 והלאה)
const isLateFor = (mode, minute, extraTime) => {
  const m = /^(\d+)/.exec(String(minute || '').trim());
  if (!m) return false;
  const n = Number(m[1]);
  if (!extraTime) return n >= 90;
  return mode === 'full' && n >= 118;
};

// בזמן הארכה, בליגה שנספרת לפי 90 דקות: התוצאה החיה שמוצגת ומחושבת (בול/כיוון,
// "אם זה נגמר עכשיו", הטבלה החיה) היא זו של סוף 90 הדקות. התוצאה האמיתית
// בהארכה נשארת ב-actual לתצוגה. reg1/reg2 נשמרים ברגע המעבר להארכה, ועד הגול
// הראשון בהארכה התוצאה האחרונה שנשמרה היא בדיוק התוצאה של 90 הדקות
const applyRegulation = (games, matches, mode) => {
  if (mode !== '90') return games;
  const byId = new Map(matches.map((m) => [String(m._id), m]));
  return games.map((g) => {
    if (!g || !g.extraTime) return g;
    const snap = byId.get(String(g.matchId))?.liveSnapshot || {};
    const r1 = snap.reg1 != null ? snap.reg1 : snap.team1Goals;
    const r2 = snap.reg2 != null ? snap.reg2 : snap.team2Goals;
    if (r1 == null || r2 == null) return g;
    return { ...g, actual: { team1Goals: g.team1Goals, team2Goals: g.team2Goals }, team1Goals: r1, team2Goals: r2, regulationOnly: true };
  });
};

module.exports = { modeOfWeek, forget, scoringResult, isExtraTime, isLateFor, applyRegulation };
