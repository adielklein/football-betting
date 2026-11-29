// מפה שנשמרת לכל הסשן: בזיכרון, ובגיבוי ב-sessionStorage - כך שגם אם
// האפליקציה נטענת מחדש (בטלפון זה קורה כשחוזרים אליה מהרקע, או אחרי עדכון)
// מה שכבר נטען לא נטען שוב. נמחק כשסוגרים את האפליקציה/הלשונית.
// אותו ממשק כמו Map: get / has / set
export const sessionMap = (name, storage) => {
  const key = `sc_${name}`;
  const st = () => {
    if (storage) return storage;
    try { return window.sessionStorage; } catch (e) { return null; }
  };
  let mem = new Map();
  try {
    const raw = st() && st().getItem(key);
    if (raw) mem = new Map(JSON.parse(raw));
  } catch (e) { /* אחסון חסום או פגום - מתחילים ריק */ }
  const persist = () => {
    try { if (st()) st().setItem(key, JSON.stringify([...mem])); } catch (e) {
      // מקום נגמר: שומרים רק את החצי החדש
      try { mem = new Map([...mem].slice(Math.floor(mem.size / 2))); st().setItem(key, JSON.stringify([...mem])); } catch (e2) { /* רק בזיכרון */ }
    }
  };
  return {
    get: (k) => mem.get(k),
    has: (k) => mem.has(k),
    set: (k, v) => { mem.set(k, v); persist(); return v; }
  };
};
