// מד שימוש במסד הנתונים (למסך "מערכת" של המנהל): כמה המסד תופס מתוך
// התקרה של המסלול החינמי, ואיזה אוספים הכי גדולים. כדי לדעת מספרים
// אמיתיים ולא הערכות לפני שהמערכת גדלה (ליגות פרטיות)
const mongoose = require('mongoose');

// MongoDB Atlas, מסלול חינמי (M0)
const FREE_TIER_BYTES = 512 * 1024 * 1024;

const collectionStats = async (db, name) => {
  try {
    const [s] = await db.collection(name).aggregate([{ $collStats: { storageStats: {} } }]).toArray();
    const st = s?.storageStats || {};
    return { name, count: st.count ?? null, dataBytes: st.size ?? null, storageBytes: st.storageSize ?? null, indexBytes: st.totalIndexSize ?? null };
  } catch (e) {
    // אם השרת לא מתיר $collStats - לפחות מספר המסמכים
    const count = await db.collection(name).estimatedDocumentCount().catch(() => null);
    return { name, count, dataBytes: null, storageBytes: null, indexBytes: null };
  }
};

const dbUsage = async () => {
  const db = mongoose.connection.db;
  if (!db) throw new Error('אין חיבור למסד');
  const stats = await db.stats();
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  const collections = (await Promise.all(names.map((n) => collectionStats(db, n))))
    .sort((a, b) => (b.storageBytes || b.dataBytes || 0) - (a.storageBytes || a.dataBytes || 0));
  // מה נספר מול התקרה: נתונים + אינדקסים (כך Atlas מודד)
  const usedBytes = (stats.dataSize || 0) + (stats.indexSize || 0);
  return {
    usedBytes,
    dataBytes: stats.dataSize || 0,
    storageBytes: stats.storageSize || 0,
    indexBytes: stats.indexSize || 0,
    objects: stats.objects || 0,
    limitBytes: FREE_TIER_BYTES,
    percent: Math.round((usedBytes / FREE_TIER_BYTES) * 1000) / 10,
    collections
  };
};

// השרת עצמו: כמה זמן הוא ער מאז שהתעורר, וזיכרון (512MB במסלול החינמי)
const serverUsage = () => {
  const m = process.memoryUsage();
  return { uptimeSeconds: Math.round(process.uptime()), rssBytes: m.rss, heapUsedBytes: m.heapUsed, memoryLimitBytes: 512 * 1024 * 1024 };
};

module.exports = { dbUsage, serverUsage, FREE_TIER_BYTES };
