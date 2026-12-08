import React, { useState } from 'react';
import { rowStyle } from '../pickerUi';
import { Sheet } from '../player/LeagueSheets';
import { triggerBox, Chevron } from './adminUi';

// בורר השבוע במסך ניהול השבועות: עונה ← חודש ← שבוע, בקיפול.
//
// קודם זה היה תפריט מרחף שנפתח בריחוף: העונה פותחת חלון לצדה, החודש
// פותח עוד אחד לצדו. בעכבר זה עובד; בטלפון אין ריחוף בכלל, ולכן צריך
// היה לקוות שנגיעה תיתפס כריחוף ולא לגלוש בטעות. כאן הכל בלחיצות,
// באותו סגנון של בורר התחרות, ובתוך רשימה אחת שאינה בורחת מהמסך.
//
// המסלול אל השבוע שנבחר נפרש מעצמו בפתיחה. הרשימה נפתחת כחלון מלמטה,
// כמו שאר הבחירות בפאנל הניהול.

const monthLabelOf = (months, monthNum) =>
  months.find((m) => m.value === parseInt(monthNum, 10))?.label || monthNum;

function WeekPicker({ organizedWeeks, months, selectedWeek, onSelect, label }) {
  const [open, setOpen] = useState(false);
  const [openSeason, setOpenSeason] = useState(null);
  const [openMonth, setOpenMonth] = useState(null);

  const seasons = Object.keys(organizedWeeks).sort().reverse();

  // איפה יושב השבוע הנבחר, כדי לפרוש אליו את הדרך
  const pathToSelected = () => {
    if (!selectedWeek) return { season: null, month: null };
    for (const season of seasons) {
      for (const monthNum of Object.keys(organizedWeeks[season])) {
        if (organizedWeeks[season][monthNum].some((w) => w._id === selectedWeek._id)) {
          return { season, month: `${season}-${monthNum}` };
        }
      }
    }
    return { season: null, month: null };
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      const path = pathToSelected();
      setOpenSeason(path.season);
      setOpenMonth(path.month);
    }
  };

  const pick = (week) => {
    onSelect(week);
    setOpen(false);
  };

  const monthName = selectedWeek ? monthLabelOf(months, selectedWeek.month) : '';
  const status = selectedWeek ? (selectedWeek.locked ? '🔒 נעול' : selectedWeek.active ? '🟢 פעיל' : '📝 טיוטה') : '';

  return (
    <div style={{ width: '100%' }}>
      <button type="button" aria-haspopup="dialog" onClick={toggle} style={{ ...triggerBox, padding: '0.7rem 0.8rem' }}>
        <span aria-hidden="true" style={{ fontSize: '1.4rem' }}>📅</span>
        <span style={{ minWidth: 0, flex: 1 }}>
          <span style={{ display: 'block', fontSize: 'var(--fs-md)', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {selectedWeek ? selectedWeek.name : label}
          </span>
          {selectedWeek && (
            <span style={{ display: 'block', fontSize: 'var(--fs-xs)', fontWeight: 500, color: 'var(--text-3, #6b7280)' }}>
              {[selectedWeek.season && `עונה ${selectedWeek.season}`, monthName, status].filter(Boolean).join(' · ')}
            </span>
          )}
        </span>
        <Chevron />
      </button>

      {open && (
        <Sheet title="📅 איזה שבוע לנהל?" sub="עונה ← חודש ← שבוע" onClose={() => setOpen(false)} labelId="admin-week-picker">
          <div style={{ marginTop: '0.7rem', maxHeight: '60vh', overflowY: 'auto' }}>
          {seasons.length === 0 && (
            <div style={{ padding: '0.6rem', fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)', textAlign: 'center' }}>
              אין שבועות עדיין
            </div>
          )}

          {seasons.map((season) => {
            const seasonOpen = openSeason === season;
            const monthNums = Object.keys(organizedWeeks[season]).sort((a, b) => parseInt(b, 10) - parseInt(a, 10));
            const weeksInSeason = monthNums.reduce((sum, m) => sum + organizedWeeks[season][m].length, 0);

            return (
              <div key={season}>
                <button
                  type="button"
                  onClick={() => setOpenSeason(seasonOpen ? null : season)}
                  style={{ ...rowStyle(false), color: 'var(--text-2, #555)' }}
                >
                  <span>📅</span>
                  <span style={{ flex: 1 }}>עונה {season}</span>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>{weeksInSeason}</span>
                  <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>{seasonOpen ? '▲' : '▼'}</span>
                </button>

                {seasonOpen && monthNums.map((monthNum) => {
                  const monthKey = `${season}-${monthNum}`;
                  const monthOpen = openMonth === monthKey;
                  const weeks = organizedWeeks[season][monthNum];

                  return (
                    <div key={monthKey} style={{ paddingInlineStart: '0.9rem' }}>
                      <button
                        type="button"
                        onClick={() => setOpenMonth(monthOpen ? null : monthKey)}
                        style={{ ...rowStyle(false), color: 'var(--text-3, #888)' }}
                      >
                        <span style={{ flex: 1 }}>{monthLabelOf(months, monthNum)}</span>
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>{weeks.length}</span>
                        <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-4, #aaa)' }}>{monthOpen ? '▲' : '▼'}</span>
                      </button>

                      {monthOpen && (
                        <div style={{ paddingInlineStart: '0.9rem' }}>
                          {weeks.map((week) => (
                            <button
                              key={week._id}
                              type="button"
                              onClick={() => pick(week)}
                              style={rowStyle(selectedWeek?._id === week._id)}
                            >
                              <span style={{ flex: 1 }}>{week.name}</span>
                              {week.locked && <span style={{ fontSize: 'var(--fs-xs)' }}>🔒</span>}
                              {week.active && !week.locked && <span style={{ fontSize: 'var(--fs-xs)' }}>🟢</span>}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
          </div>
        </Sheet>
      )}
    </div>
  );
}

export default WeekPicker;
