import React from 'react';
import useTabRoute from '../../services/useTabRoute';

// לשוניות משנה בתוך לשונית ראשית (למשל מערכת ← לוגים). גם הן בכתובת,
// כדי שקישור, רענון וכפתור "חזור" ינחתו בדיוק באותו מקום.
//
// tabs: [{ key, label, icon, badge }]
function SubTabs({ parent, tabs, children }) {
  const keys = tabs.map((t) => t.key);
  const [active, setActive] = useTabRoute(keys, keys[0], { prefix: `admin/${parent}` });

  return (
    <div>
      {tabs.length > 1 && (
        <div role="tablist" style={{ display: 'flex', gap: '6px', marginBottom: '0.75rem', overflowX: 'auto', padding: '2px 2px 4px' }}>
          {tabs.map((t) => {
            const on = t.key === active;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setActive(t.key)}
                style={{
                  position: 'relative', flex: '1 0 auto', padding: '0.55rem 0.8rem', borderRadius: '12px', cursor: 'pointer', fontFamily: 'inherit',
                  border: `2px solid ${on ? 'var(--theme-primary, #007bff)' : 'transparent'}`,
                  background: on ? 'var(--surface, #fff)' : 'color-mix(in srgb, var(--surface, #fff) 82%, transparent)',
                  color: on ? 'var(--theme-primary-text, #007bff)' : 'var(--text-2, #555)', fontWeight: on ? 800 : 700, fontSize: 'var(--fs-sm)',
                  boxShadow: on ? '0 2px 8px rgba(0,0,0,0.12)' : 'none', whiteSpace: 'nowrap'
                }}
              >
                {t.icon} {t.label}
                {t.badge > 0 && (
                  <span style={{
                    marginInlineStart: '6px', background: '#ff3b30', color: '#fff', borderRadius: '999px',
                    fontSize: 'var(--fs-xs)', padding: '1px 6px', fontWeight: 700
                  }}>{t.badge}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
      {children(active)}
    </div>
  );
}

export default SubTabs;
