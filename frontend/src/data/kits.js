// מבנה חולצת הבית של כל קבוצה, לפי מספר הקבוצה ב-365 (team1ExternalId /
// team2ExternalId על המשחק). 365 מחזירים רק שני צבעים אחידים לקבוצה, בלי
// תבנית - ולכן ברצלונה יצאה כחולה אחידה וניוקאסל שחורה. כאן נכתב ידנית
// המבנה המסורתי: פסים, חצאים, שרוולים וכו'. בלי ספונסר ובלי סמל יצרן -
// רק הסמל של הקבוצה על החזה, כמו בשאר האפליקציה.
//
// קבוצה שלא כאן מקבלת חולצה אחידה בצבע מ-365. כשקבוצה מחליפה מבנה (נדיר -
// רובן שומרות עליו שנים), מעדכנים כאן.
//
// p: solid | stripes | hoops | halves | sash | checks | band | centerband
// body: צבע הבסיס. alt: הצבע השני של התבנית. sleeves / collar: אופציונלי.
// פרטים (לקבוצות הגדולות, אופציונלי): neck: crew | v | polo (ברירת מחדל
// עגול), trim2: פס שני בצווארון, cuff / cuff2: שוליים בשרוול ופס דק בהם
// (ברירת מחדל: צבע הצווארון), side: פנלים בצדדים, piping: פס דק בצד,
// placket / button: הלשונית והכפתורים בפולו, sw: רוחב פס (ברירת מחדל 9).
// אלה העיצובים הקלאסיים של כל קבוצה, לא חולצת העונה המדויקת.

const W = '#FFFFFF';
const K = '#111111';

export const KITS = {
  // ===== פרמייר ליג =====
  104: { p: 'solid', body: '#EF0107', sleeves: W, neck: 'crew', collar: W, trim2: '#9C824A', cuff: W, cuff2: '#EF0107' },          // ארסנל
  38: { p: 'stripes', body: '#0057B8', alt: W, collar: '#0057B8' },     // ברייטון
  110: { p: 'solid', body: '#6CABDD', neck: 'crew', collar: '#1C2C5B', cuff: '#6CABDD', cuff2: '#1C2C5B' },                      // מנצ'סטר סיטי
  108: { p: 'solid', body: '#C8102E', neck: 'crew', collar: W, cuff: '#C8102E', cuff2: W },              // ליברפול
  50: { p: 'stripes', body: '#DA291C', alt: K, collar: K },             // בורנמות'
  36: { p: 'solid', body: W, collar: '#1D428A' },                       // לידס
  107: { p: 'solid', body: '#003399', collar: W },                      // אברטון
  106: { p: 'solid', body: '#034694', neck: 'crew', collar: W, trim2: '#DBA111', cuff: '#034694', cuff2: W },                      // צ'לסי
  114: { p: 'solid', body: W, neck: 'v', collar: '#132257', cuff: '#132257' },                      // טוטנהאם
  63: { p: 'stripes', body: '#E30613', alt: W, sleeves: K, collar: K }, // ברנטפורד
  11: { p: 'stripes', body: '#F5A12D', alt: K, collar: K },             // האל סיטי
  109: { p: 'solid', body: '#670E36', sleeves: '#95BFE5', neck: 'v', collar: '#95BFE5', trim2: '#670E36', cuff: '#670E36', cuff2: '#95BFE5' }, // אסטון וילה
  116: { p: 'stripes', body: K, alt: W, neck: 'crew', collar: K, cuff: K },                    // ניוקאסל
  24: { p: 'solid', body: '#59CBE8', collar: W },                       // קובנטרי
  120: { p: 'solid', body: W, collar: K },                              // פולהאם
  9: { p: 'solid', body: '#0044A9', collar: W },                        // איפסוויץ'
  29: { p: 'solid', body: '#DD0000', collar: W },                       // נוטינגהאם פורסט
  117: { p: 'stripes', body: '#EB172B', alt: W, collar: K },            // סנדרלנד
  105: { p: 'solid', body: '#DA291C', neck: 'v', collar: W, trim2: K, cuff: W, cuff2: K },                      // מנצ'סטר יונייטד
  10: { p: 'stripes', body: '#C4122E', alt: '#1B458F', collar: '#1B458F' }, // קריסטל פאלאס

  // ===== לה ליגה =====
  132: { p: 'stripes', body: '#A50044', alt: '#004D98', neck: 'crew', collar: '#EDBB00', trim2: '#004D98', cuff: '#EDBB00', cuff2: '#A50044' }, // ברצלונה
  131: { p: 'solid', body: W, neck: 'v', collar: '#1E2A5A', trim2: '#C9A227', cuff: '#1E2A5A', cuff2: '#C9A227', piping: '#C9A227' },                      // ריאל מדריד
  134: { p: 'stripes', body: '#CB3524', alt: W, sleeves: '#CB3524', neck: 'v', collar: '#272E61', trim2: '#CB3524', cuff: '#272E61', cuff2: W }, // אתלטיקו
  146: { p: 'stripes', body: '#00954C', alt: W, neck: 'crew', collar: '#00954C', cuff: '#00954C' },    // בטיס
  154: { p: 'stripes', body: '#0067B1', alt: W, collar: '#0067B1' },    // ריאל סוסיאדד
  135: { p: 'solid', body: W, neck: 'v', collar: '#D2152B', cuff: '#D2152B' },                      // סביליה
  137: { p: 'solid', body: W, collar: '#00804A' },                      // ראסינג
  144: { p: 'stripes', body: '#EE2523', alt: W, neck: 'crew', collar: K, cuff: K },            // אתלטיק בילבאו
  168: { p: 'stripes', body: '#0761AF', alt: W, collar: '#0761AF' },    // אלאבס
  133: { p: 'solid', body: '#FFE667', collar: '#005187' },              // ויאריאל
  136: { p: 'stripes', body: '#007FC8', alt: W, collar: '#007FC8' },    // אספניול
  148: { p: 'stripes', body: '#0062B8', alt: W, collar: '#0062B8' },    // דפורטיבו
  143: { p: 'solid', body: '#D91A21', collar: '#0A346F' },              // אוסאסונה
  158: { p: 'solid', body: '#8AC3EE', collar: W },                      // סלטה
  174: { p: 'sash', body: W, alt: '#E53027', collar: '#E53027' },       // ראיו ואיקנו
  139: { p: 'solid', body: W, neck: 'crew', collar: K, cuff: K, cuff2: '#EE3524' },                              // ולנסיה
  140: { p: 'solid', body: '#005999', collar: W },                      // חטאפה
  150: { p: 'stripes', body: '#00519E', alt: '#B4053F', collar: '#00519E' }, // לבאנטה
  156: { p: 'band', body: W, alt: '#05642C', collar: '#05642C' },       // אלצ'ה
  152: { p: 'stripes', body: '#0E5FA9', alt: W, collar: '#0E5FA9' },    // מלאגה

  // ===== ליגת העל =====
  567: { p: 'solid', body: '#E30613', neck: 'crew', collar: W, cuff: W },                      // הפועל תל אביב
  566: { p: 'solid', body: '#FFE600', neck: 'v', collar: '#1B2C60', cuff: '#1B2C60', cuff2: '#FFE600' },              // מכבי תל אביב
  579: { p: 'solid', body: '#E30613', neck: 'v', collar: W, cuff: W },                      // הפועל באר שבע
  559: { p: 'solid', body: '#FFD200', neck: 'crew', collar: K, cuff: K, cuff2: '#FFD200' },                      // בית"ר ירושלים
  562: { p: 'solid', body: '#00843D', neck: 'v', collar: W, trim2: '#00843D', side: W, cuff: W, cuff2: '#00843D' },                      // מכבי חיפה
  560: { p: 'solid', body: '#FFE200', collar: K },                      // מכבי נתניה
  561: { p: 'solid', body: '#C8102E', collar: W },                      // בני סכנין
  575: { p: 'solid', body: '#E30613', collar: W },                      // הפועל חיפה
  564: { p: 'solid', body: '#0033A0', collar: W },                      // מכבי פתח תקוה
  614: { p: 'solid', body: '#E30613', collar: K },                      // הפועל ירושלים
  563: { p: 'solid', body: '#1A4CA1', collar: W },                      // עירוני קרית שמונה
  571: { p: 'stripes', body: '#003DA5', alt: W, collar: '#003DA5' },    // הפועל פתח תקוה
  574: { p: 'solid', body: '#E30613', collar: W },                      // הפועל רמת גן

  // ===== ליגת האלופות (שאינן למעלה) =====
  480: { p: 'centerband', body: '#004170', alt: '#DA291C', neck: 'crew', collar: '#004170', trim2: '#DA291C', cuff: '#004170', cuff2: '#DA291C' }, // פ.ס.ז'
  6117: { p: 'solid', body: '#0A4FA6', collar: W },                     // קומו
  1169: { p: 'stripes', body: '#0066B3', alt: K, collar: K },           // קלאב ברוז'
  890: { p: 'hoops', body: '#00A859', alt: W, collar: '#00A859' },      // ספורטינג ליסבון
  341: { p: 'solid', body: '#FDE100', neck: 'crew', collar: K, cuff: K, piping: K },                      // דורטמונד
  331: { p: 'solid', body: '#DC052D', neck: 'crew', collar: W, trim2: '#0066B2', cuff: '#DC052D', cuff2: W, side: '#B00020' },                      // באיירן מינכן
  338: { p: 'band', body: W, alt: '#E32219', collar: '#E32219' },       // שטוטגרט
  224: { p: 'stripes', body: '#0068A8', alt: K, neck: 'crew', collar: K, cuff: K, cuff2: '#C9A227' },            // אינטר
  225: { p: 'solid', body: '#8E1F2F', neck: 'v', collar: '#F0BC42', trim2: '#8E1F2F', cuff: '#F0BC42' },              // רומא
  945: { p: 'halves', body: '#FDB912', alt: '#A90432', collar: '#A90432' }, // גלאטסראיי
  946: { p: 'stripes', body: '#1C2C5B', alt: '#FFED00', collar: '#1C2C5B' }, // פנרבחצ'ה
  1955: { p: 'stripes', body: '#F26522', alt: K, collar: K },           // שחטאר
  725: { p: 'stripes', body: '#ED1C24', alt: W, collar: '#ED1C24' },    // פ.ס.וו
  887: { p: 'stripes', body: '#0059A8', alt: W, neck: 'crew', collar: '#0059A8', cuff: '#0059A8' },    // פורטו
  234: { p: 'solid', body: '#12A0D7', neck: 'crew', collar: W, cuff: '#12A0D7', cuff2: W },                      // נאפולי
  7171: { p: 'solid', body: W, collar: '#DD0741' },                     // לייפציג
  691: { p: 'halves', body: '#E30613', alt: W, collar: K },             // פיינורד
  481: { p: 'solid', body: '#FFE500', sleeves: '#E2001A', collar: '#E2001A' }, // לאנס
  478: { p: 'solid', body: '#E01E13', collar: '#1F2D5C' },              // ליל
  1789: { p: 'halves', body: W, alt: '#E30613', collar: '#E30613' },    // סלאביה פראג

  // ===== נוספו: כל הקבוצות שיש להן דמות גולי =====
  12: { p: 'solid', body: '#6C1D45', sleeves: '#99D6EA', collar: '#99D6EA' }, // ברנלי
  113: { p: 'solid', body: '#7A263A', sleeves: '#1BB1E7', collar: '#1BB1E7' }, // ווסטהאם
  15: { p: 'solid', body: '#FDB913', collar: K },                       // וולבס
  175: { p: 'stripes', body: '#CD2534', alt: W, collar: '#CD2534' },    // ג'ירונה
  142: { p: 'solid', body: '#E20613', collar: K },                      // מיורקה
  193: { p: 'solid', body: '#0046AD', collar: W },                      // אוביידו
  333: { p: 'solid', body: K, sleeves: '#E32221', collar: '#E32221' },  // לברקוזן
  337: { p: 'solid', body: K, collar: '#E1000F' },                      // איינטרכט פרנקפורט
  354: { p: 'solid', body: '#E2001A', collar: K },                      // פרייבורג
  351: { p: 'solid', body: '#1C63B7', collar: W },                      // הופנהיים
  332: { p: 'solid', body: '#1D9053', collar: W },                      // ורדר ברמן
  339: { p: 'solid', body: '#65B32E', sleeves: W, collar: W },          // וולפסבורג
  349: { p: 'solid', body: W, collar: '#00A651' },                      // גלדבאך
  392: { p: 'solid', body: '#EB1923', collar: W },                      // אוניון ברלין
  358: { p: 'halves', body: '#BA3733', alt: '#46714D', collar: W },     // אאוגסבורג
  352: { p: 'solid', body: '#ED1C24', collar: W },                      // מיינץ
  434: { p: 'solid', body: '#E2001A', sleeves: '#003B79', collar: '#003B79' }, // היידנהיים
  359: { p: 'solid', body: '#624839', collar: W },                      // סנט פאולי
  350: { p: 'solid', body: W, collar: '#ED1C24' },                      // קלן
  334: { p: 'solid', body: W, collar: '#0A3F86' },                      // המבורג
  232: { p: 'stripes', body: '#1E71B8', alt: K, collar: K },            // אטאלנטה
  245: { p: 'stripes', body: '#A21C26', alt: '#1A2F48', collar: '#1A2F48' }, // בולוניה
  243: { p: 'halves', body: '#B0102B', alt: '#002350', collar: '#002350' }, // קליארי
  290: { p: 'stripes', body: '#C8102E', alt: '#8A8D8F', collar: '#8A8D8F' }, // קרמונזה
  228: { p: 'solid', body: '#5B2B82', collar: W },                      // פיורנטינה
  231: { p: 'halves', body: '#C8102E', alt: '#002147', collar: '#002147' }, // ג'נואה
  316: { p: 'solid', body: '#003E81', sleeves: '#FFD700', collar: '#FFD700' }, // ורונה
  226: { p: 'stripes', body: W, alt: K, sw: 11, neck: 'polo', collar: K, placket: K, button: '#C9A227', cuff: K, cuff2: '#C9A227' },                    // יובנטוס
  236: { p: 'solid', body: '#87D8F7', collar: W },                      // לאציו
  246: { p: 'stripes', body: '#FFD700', alt: '#D71920', collar: '#D71920' }, // לצ'ה
  227: { p: 'stripes', body: '#FB090B', alt: K, neck: 'polo', collar: K, placket: K, button: W, cuff: K },            // מילאן
  241: { p: 'solid', body: W, collar: K },                              // פארמה
  248: { p: 'stripes', body: K, alt: '#0055A4', collar: K },            // פיזה
  266: { p: 'stripes', body: '#00A752', alt: K, collar: K },            // סאסואולו
  235: { p: 'solid', body: '#8A1E03', collar: W },                      // טורינו
  229: { p: 'stripes', body: K, alt: W, collar: K },                    // אודינזה
  569: { p: 'solid', body: '#FFD200', collar: '#C8102E' },              // מ.ס. אשדוד
  606: { p: 'solid', body: '#0055A4', collar: W },                      // עירוני טבריה
  45617: { p: 'solid', body: '#0B8A3E', collar: W },                    // מכבי בני ריינה
  469: { p: 'solid', body: W, collar: '#2FAEE0' },                      // מרסיי
  471: { p: 'halves', body: '#E51B22', alt: W, collar: '#E51B22' },     // מונאקו
  690: { p: 'centerband', body: W, alt: '#D2122E', collar: W },         // אייאקס
  888: { p: 'solid', body: '#E83030', neck: 'crew', collar: W, cuff: W },                      // בנפיקה
  754: { p: 'hoops', body: '#018749', alt: W, neck: 'polo', collar: W, placket: W, button: '#018749', cuff: W },      // סלטיק
  753: { p: 'solid', body: '#1B458F', collar: W },                      // ריינג'רס
  947: { p: 'halves', body: K, alt: W, collar: K },                     // בשיקטאש
  465: { p: 'solid', body: W, collar: '#DA0812' },                      // ליון
  866: { p: 'band', body: '#003A70', alt: '#FFC72C', collar: '#003A70' }, // בוקה ג'וניורס
  868: { p: 'sash', body: W, alt: '#E30613', collar: K },               // ריבר פלייט
  7549: { p: 'solid', body: '#FFD100', collar: '#1E3A8A' },             // אל-נאסר

  // ===== נבחרות =====
  5055: { p: 'checks', body: W, alt: '#FF0000', collar: '#1B2A5C' },    // קרואטיה
  2378: { p: 'stripes', body: '#75AADB', alt: W, neck: 'crew', collar: K, cuff: K },           // ארגנטינה
  5070: { p: 'stripes', body: '#D52B1E', alt: W, collar: '#0038A8' },   // פרגוואי
  2379: { p: 'solid', body: '#FEDD00', neck: 'crew', collar: '#009C3B', cuff: '#009C3B' },             // ברזיל
  2372: { p: 'solid', body: W, neck: 'v', collar: K, cuff: K, cuff2: '#DD0000' },                             // גרמניה
  5061: { p: 'solid', body: '#233E8B', neck: 'crew', collar: W, trim2: '#D21034', cuff: '#233E8B', cuff2: '#D21034' },             // צרפת
  5050: { p: 'solid', body: '#C60B1E', neck: 'crew', collar: '#FFC400', cuff: '#C60B1E', cuff2: '#FFC400' },             // ספרד
  5054: { p: 'solid', body: W, collar: '#1B2A5C' },                     // אנגליה
  5028: { p: 'solid', body: '#A6192E', collar: '#006600' },             // פורטוגל
  2375: { p: 'solid', body: '#0066CC', collar: W },                     // איטליה
  2377: { p: 'solid', body: '#F36C21', collar: K },                     // הולנד
  2373: { p: 'solid', body: '#C8102E', collar: K },                     // בלגיה
  5034: { p: 'solid', body: W, neck: 'crew', collar: '#0038B8', cuff: '#0038B8' },                     // ישראל
  5027: { p: 'solid', body: '#C8102E', collar: W },                     // דנמרק
  5073: { p: 'solid', body: '#5CBFEB', collar: K },                     // אורוגוואי
  5093: { p: 'solid', body: '#C1272D', collar: '#006233' },             // מרוקו
  2389: { p: 'solid', body: W, collar: '#1B2A5C' },                     // ארה"ב
  5106: { p: 'solid', body: '#006847', collar: W },                     // מקסיקו
  2382: { p: 'solid', body: '#1E3A8A', collar: W },                     // יפן
  5038: { p: 'solid', body: W, collar: '#DC143C' },                     // פולין
  5069: { p: 'solid', body: '#1B2A5C', collar: W },                     // סקוטלנד
  2374: { p: 'solid', body: '#C6363C', collar: W },                     // סרביה
  5047: { p: 'solid', body: '#E30A17', collar: W },                     // טורקיה
  5032: { p: 'solid', body: '#D52B1E', collar: W },                     // שווייץ
  5057: { p: 'solid', body: '#FFD700', collar: '#0057B7' },             // אוקראינה
  5040: { p: 'solid', body: '#D7141A', collar: '#11457E' },             // צ'כיה
};

export const kitFor = (externalId) => (externalId != null ? KITS[String(externalId)] || null : null);

// ---- איזו חולצה מציגים לכל קבוצה במשחק ----
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(String(hex).slice(i, i + 2), 16));
const distance = (a, b) => {
  if (!/^#[0-9a-f]{6}$/i.test(a || '') || !/^#[0-9a-f]{6}$/i.test(b || '')) return Infinity;
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};
const CLASH = 110;

// מחזיר לכל צד { kit } (מבנה מהטבלה), { color } (חולצה אחידה מ-365) או null.
// הטבלה היא של חולצות בית. כשהבית של האורחת מתנגש בבית של המארחת (ליברפול
// מול ארסנל - שתיהן אדומות), האורחת מקבלת חולצה אחידה בצבע ש-365 בחר לה,
// שהוא התלבושת השנייה שלה
export const shirtsForMatch = (match) => {
  const k1 = kitFor(match?.team1ExternalId);
  const k2 = kitFor(match?.team2ExternalId);
  const c1 = match?.team1Color || null;
  const c2 = match?.team2Color || null;
  const team1 = k1 ? { kit: k1 } : c1 ? { color: c1 } : null;
  const homeMain = k1?.body || c1;
  let team2 = k2 ? { kit: k2 } : c2 ? { color: c2 } : null;
  // שתי חולצות עם תבנית ושני צבעים (ברצלונה מול אתלטיקו) נבדלות גם כשהצבע
  // הראשי קרוב - מתנגשות רק אם גם הצבע השני דומה (ברנטפורד מול סנדרלנד).
  // אחרת אתלטיקו יצאה חולצה לבנה אחידה שלא דומה לשום דבר שלה
  const twoTone = (k) => k && k.alt && k.p !== 'solid';
  const altsDiffer = twoTone(k1) && twoTone(k2) && distance(k1.alt, k2.alt) >= CLASH;
  if (k2 && c2 && !altsDiffer && distance(homeMain, k2.body) < CLASH && distance(homeMain, c2) >= CLASH) {
    team2 = { color: c2 };
  }
  return { team1, team2 };
};
