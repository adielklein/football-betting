import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import react from '@vitejs/plugin-react';

// הקומיט שממנו נבנתה החבילה, חתום לתוך index.html.
//
// Render מזריק את RENDER_GIT_COMMIT לסביבת הבנייה, ולכן אין מה לתחזק כאן.
// index.html נבחר כי הוא הקובץ היחיד שתמיד מוגש ואף פעם לא נשמר בקאש
// לאורך זמן - שאילתה אחת עליו עונה מה בדיוק רץ בפרודקשן.
const COMMIT = process.env.RENDER_GIT_COMMIT || 'dev';

const stampCommit = () => ({
  name: 'stamp-commit',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { name: 'app-commit', content: COMMIT }, injectTo: 'head' }
  ]
});

// אתר הניסוי ב-Render נבנה עם APP_ENV=staging. השם והאייקון של האפליקציה
// במסך הבית נקבעים ברגע ההוספה, מתוך index.html וה-manifest - ולכן הם
// מוחלפים כבר בבנייה, כדי שאפשר יהיה להבדיל בין שתי האפליקציות בטלפון
const IS_STAGING_BUILD = process.env.APP_ENV === 'staging';

const stagingIdentity = () => ({
  name: 'staging-identity',
  transformIndexHtml: (html) => !IS_STAGING_BUILD ? html : html
    .replace('href="/manifest.json"', 'href="/manifest-staging.json"')
    .replace('href="/logo192.png"', 'href="/logo192-staging.png"')
    .replace(/(name="apple-mobile-web-app-title" content=")[^"]*"/, '$1סביבת עבודה"')
    .replace(/<title>[^<]*<\/title>/, '<title>🧪 סביבת עבודה - הימורי כדורגל</title>')
});

// מדיניות סקריפטים: רצים רק קבצים מהאתר עצמו, והסקריפטים שכתובים בתוך
// index.html לפי טביעת האצבע שלהם. סקריפט שמישהו יצליח להזריק לדף לא ירוץ,
// ולכן לא יוכל לקרוא את טוקן ההתחברות. הטביעות מחושבות בכל בנייה, ורץ אחרון
// כדי לחתום על הנוסח הסופי.
const scriptPolicy = () => ({
  name: 'script-policy',
  apply: 'build',
  transformIndexHtml: {
    order: 'post',
    handler: (html) => {
      const hashes = [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
      const policy = `script-src 'self' ${hashes.join(' ')}; object-src 'none'; base-uri 'self'; form-action 'self'`;
      return html.replace(/<head>/, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}">`);
    }
  }
});

export default defineConfig({
  plugins: [react(), stampCommit(), stagingIdentity(), scriptPolicy()],

  // כל קבצי המקור כאן הם .js גם כשיש בהם JSX. Vite קובע איך לפרסר קובץ לפי
  // הסיומת בלבד, ועל .js הוא מריץ loader של JS רגיל שלא יודע לקרוא JSX -
  // ולכן בלי ההגדרה הזו כל קומפוננטה נופלת בבנייה.
  // החלופה היא לשנות סיומת של כ-30 קבצים, וזה לא שווה את זה.
  // שימו לב ל-exclude: ברירת המחדל של Vite היא להחריג .js לגמרי
  // (exclude: /\.js$/), והיא גוברת על include. בלי לאפס אותה במפורש
  // ההגדרה כאן פשוט לא נכנסת לתוקף וה-JSX נשאר כמו שהוא.
  esbuild: {
    include: /src\/.*\.jsx?$/,
    exclude: [],
    loader: 'jsx'
  },

  optimizeDeps: {
    esbuildOptions: { loader: { '.js': 'jsx' } }
  },

  build: {
    // Render מוגדר לפרסם את התיקייה build. שמירה על השם חוסכת שינוי
    // הגדרות בשרת, ובעיקר חוסכת דיפלוי שעולה לתיקייה ריקה.
    outDir: 'build',
    sourcemap: false
  },

  server: {
    port: 3000,
    open: true
  }
});
