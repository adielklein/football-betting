// מסכי Gamball Wrapped מתוך הנתונים שהשרת מחשב (backend/services/wrapped.js).
export const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
export const periodLabel = ({ season, month }) => (month ? `${MONTHS[month - 1]} ${season}` : `עונת ${season}`);

export const wrappedSlides = (w, label) => {
  if (!w) return [];
  const kicker = `Gamball Wrapped · ${label}`;
  const slides = [];
  slides.push({
    kicker, theme: 'red', mood: 'celebrate', title: w.exacts === 1 ? 'ניחשת בדיוק' : 'ניחשת',
    big: String(w.exacts), bigLabel: w.exacts === 1 ? 'בול אחד 🎯' : 'בולים 🎯',
    lines: [w.exactsBetterThanPct > 0 ? `יותר מ-${w.exactsBetterThanPct}% מהשחקנים` : null, `מתוך ${w.bets} הימורים`]
  });
  if (w.bestTeam) {
    slides.push({
      kicker, theme: 'team', mood: 'idle', title: 'הקבוצה שהכי עבדה לך',
      barTitle: w.bestTeam.name, barSub: `ניחשת נכון ${w.bestTeam.hit} מתוך ${w.bestTeam.n} משחקים שלה`, bar: w.bestTeam.pct,
      lines: w.worstTeam ? [`והכי פחות: ${w.worstTeam.name} · ${w.worstTeam.hit} מתוך ${w.worstTeam.n} 😅`] : null
    });
  }
  slides.push({
    kicker, theme: 'orange', mood: w.rank <= 3 ? 'celebrate' : 'idle', crown: w.rank === 1, title: 'המקום שלך בטבלה',
    big: String(w.rank), bigLabel: `מתוך ${w.of}`,
    lines: [`${w.points} נקודות`, `${w.accuracy}% כיוונים נכונים`]
  });
  slides.push({ kicker, theme: 'night', mood: 'idle', crown: true, title: 'התואר שלך', hero: w.title.title, sub2: w.title.line });
  if (w.vsBot) {
    const { won, lost } = w.vsBot;
    slides.push({
      kicker, theme: 'blue', mood: won > lost ? 'celebrate' : won < lost ? 'sad' : 'idle', title: 'מול McCannkey 🐒',
      big: `${won}-${lost}`, bigLabel: 'שבועות',
      lines: [won > lost ? 'המחשב לא עומד בקצב שלך!' : won < lost ? 'הפעם המחשב לקח - יש עונה לתקן 😤' : 'תיקו עם המחשב']
    });
  }
  return slides;
};
