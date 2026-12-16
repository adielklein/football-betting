// בונה את services/goliCatalog.json - רשימת ערכות הנושא והדמויות (גולי)
// מהקבצים של האפליקציה (frontend/src/themes.js, avatars.js), כדי שרובוגול
// יוכל להציע אותן בשמות. להריץ אחרי הוספת ערכה או דמות:
//   node tools/buildGoliCatalog.js
// הבדיקה services/goliCatalog.test.js נכשלת אם הקובץ לא מעודכן.
const fs = require('fs');
const path = require('path');

const Q = "'((?:\\\\'|[^'])*)'";
const unq = (s) => s.replace(/\\'/g, "'");

function parseCatalog(themesSrc, avatarsSrc) {
  const themes = [];
  const seen = new Set();
  const add = (key, name) => { if (!seen.has(key)) { seen.add(key); themes.push({ key, name: unq(name) }); } };
  const lines = themesSrc.split('\n');
  for (let i = 0; i < lines.length; i++) {
    let m = lines[i].match(new RegExp(`^  ([a-z_0-9]+): team\\(${Q}`));
    if (m) { add(m[1], m[2]); continue; }
    m = lines[i].match(/^  ([a-z_0-9]+): \{\s*$/);
    if (m) {
      const nm = lines[i + 1]?.match(new RegExp(`^\\s+name: ${Q}`));
      if (nm) add(m[1], nm[1]);
    }
  }
  const avatars = [...avatarsSrc.matchAll(new RegExp(`\\{ id: ${Q}, name: ${Q}, cat: ${Q}`, 'g'))]
    .map((m) => ({ id: unq(m[1]), name: unq(m[2]), cat: m[3] }));
  return { themes, avatars };
}

function readFrontend(root = path.join(__dirname, '..', '..', 'frontend', 'src')) {
  return parseCatalog(fs.readFileSync(path.join(root, 'themes.js'), 'utf8'), fs.readFileSync(path.join(root, 'avatars.js'), 'utf8'));
}

if (require.main === module) {
  const cat = readFrontend();
  fs.writeFileSync(path.join(__dirname, '..', 'services', 'goliCatalog.json'), JSON.stringify(cat, null, 1) + '\n');
  console.log(`${cat.themes.length} ערכות, ${cat.avatars.length} דמויות`);
}

module.exports = { parseCatalog, readFrontend };
