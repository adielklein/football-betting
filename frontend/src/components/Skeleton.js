import React from 'react';
import { BallLoader } from './Motifs';

// שלד טעינה: צורות אפורות מהבהבות במקום שבו התוכן יופיע. במקום ספינר
// במסך ריק - זה מרגיש מהיר יותר, והמסך לא קופץ כשהתוכן מגיע.

const bar = (height, width = '100%', radius = 8) => ({
  height, width, borderRadius: radius,
  background: 'linear-gradient(90deg, var(--surface-2, #f3f5f8) 25%, var(--surface-3, #e6e9ee) 50%, var(--surface-2, #f3f5f8) 75%)',
  backgroundSize: '200% 100%',
  animation: 'shimmer 1.2s linear infinite'
});

export const SkeletonBar = ({ height = 14, width, radius }) => (
  <div aria-hidden="true" className="skeleton" style={bar(height, width, radius)} />
);

/** רשימת שורות (טבלה, היסטוריה) */
// כדור מתגלגל מעל השלד - שיהיה ברור שמשהו בדרך, ושזה עדיין כדורגל
const LoaderBall = () => (
  <div style={{ display: 'flex', justifyContent: 'center', padding: '0.4rem 0 0.2rem' }}><BallLoader size={34} /></div>
);

export function SkeletonRows({ rows = 6, label = 'טוען...' }) {
  return (
    <div className="card" role="status" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      <LoaderBall />
      <SkeletonBar height={18} width="45%" />
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <SkeletonBar height={22} width="22px" radius={11} />
          <div style={{ flex: 1 }}><SkeletonBar height={14} width={`${70 - (i % 3) * 12}%`} /></div>
          <SkeletonBar height={22} width="44px" radius={10} />
        </div>
      ))}
    </div>
  );
}

/** כרטיסי הימור, באותה צורה בדיוק כמו כרטיס משחק אמיתי: ליגה ותאריך למעלה,
    שתי קבוצות בקצוות ושתי תיבות ניחוש באמצע, וכפתור "נתונים" מתחת.
    finished: במקום תיבות - תוצאה ותג "שלך" (כמו במשחקים שהסתיימו) */
export function SkeletonBetCards({ cards = 3, finished = false, label = 'טוען משחקים...', ball = true }) {
  return (
    <div role="status" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      {ball && <LoaderBall />}
      {Array.from({ length: cards }, (_, i) => (
        <div key={i} className="card skeleton-card" style={{
          padding: '0.7rem', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 10,
          animationDelay: `${i * 0.08}s`
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <SkeletonBar height={12} width="18px" radius={4} />
              <SkeletonBar height={20} width="64px" radius={6} />
            </div>
            <SkeletonBar height={12} width="74px" radius={6} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'center' }}><SkeletonBar height={16} width={`${68 - (i % 3) * 10}%`} /></div>
            {finished ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                <SkeletonBar height={30} width="78px" radius={8} />
                <SkeletonBar height={18} width="64px" radius={9} />
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <SkeletonBar height={46} width="46px" radius={12} />
                <SkeletonBar height={10} width="4px" radius={2} />
                <SkeletonBar height={46} width="46px" radius={12} />
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'center' }}><SkeletonBar height={16} width={`${56 + (i % 2) * 14}%`} /></div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center' }}><SkeletonBar height={26} width="80px" radius={13} /></div>
        </div>
      ))}
    </div>
  );
}

/** מסך הסטטיסטיקה */
export function SkeletonStats({ label = 'טוען סטטיסטיקות...' }) {
  return (
    <div role="status" aria-label={label} style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
      <LoaderBall />
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <SkeletonBar height={120} width="120px" radius={60} />
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <SkeletonBar height={12} /><SkeletonBar height={12} width="80%" /><SkeletonBar height={12} width="60%" />
        </div>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
        <SkeletonBar height={64} radius={12} /><SkeletonBar height={64} radius={12} /><SkeletonBar height={64} radius={12} />
      </div>
      <div className="card"><SkeletonBar height={18} width="40%" /><div style={{ height: 10 }} /><SkeletonBar height={70} radius={12} /></div>
    </div>
  );
}
