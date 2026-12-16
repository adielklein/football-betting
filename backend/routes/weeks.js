const express = require('express');
const Week = require('../models/Week');
const Match = require('../models/Match');
const { sortMatches } = require('../utils/matchOrder');
const League = require('../models/League');
const { sendWeekActivationNotification } = require('../services/pushNotifications');
const { logAdminAction } = require('../services/auditService');
const { requireAdmin } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromWeekParam, fromMatchParam, fromBodyWeek, fromCurrentLeague } = require('../middleware/leagueManager');
const router = express.Router();

// Get all weeks
router.get('/', async (req, res) => {
  try {
    // רק השבועות של הליגה הפרטית של הבקשה (services/leagueScope)
    const { leagueFilter } = require('../services/leagueScope');
    const weeks = await Week.find(leagueFilter(req)).sort({ createdAt: 1 });
    res.json(weeks);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get week by ID with matches
router.get('/:id', async (req, res) => {
  try {
    const week = await Week.findById(req.params.id);
    const { weekInScope } = require('../services/leagueScope');
    if (!week || !(await weekInScope(req, req.params.id, '_id privateLeagueId'))) {
      return res.status(404).json({ message: 'Week not found' });
    }
    
    const matches = await Match.find({ weekId: req.params.id });
    // אותו סדר כמו בכל המסכים: ליגה ואז מועד. כאן leagueId לא מאוכלס (כדי לא
    // לשנות את צורת התשובה), ולכן הליגות נשלפות בנפרד
    const leagues = await League.find({ _id: { $in: [...new Set(matches.map((m) => String(m.leagueId)).filter((x) => x && x !== 'null' && x !== 'undefined'))] } }, 'name order').lean();
    const leagueById = new Map(leagues.map((l) => [String(l._id), l]));

    res.json({ week, matches: sortMatches(matches, (m) => leagueById.get(String(m.leagueId)) || null) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create new week
// הצעות לשם שבוע חדש (services/weekNaming.js + weekNamesAi.js).
// body: { from, to } - טווח התאריכים (YYYY-MM-DD). בלעדיו - החלון הבא לפי
// היום (אמצע שבוע / סופ"ש). מחזיר גם את החלון השני, להחלפה בלחיצה
router.post('/name-suggestions', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  const naming = require('../services/weekNaming');
  const { aiSuggestions } = require('../services/weekNamesAi');
  const { fetchUpcomingFixtures } = require('../services/scores365Api');
  const { leagueFilter } = require('../services/leagueScope');
  try {
    const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const options = naming.windows(naming.israelToday());
    let from = isDate(req.body?.from) ? req.body.from : options[0].from;
    let to = isDate(req.body?.to) ? req.body.to : options[0].to;
    if (to < from) [from, to] = [to, from];

    // כל התחרויות הפעילות שיש להן לוח משחקים, במקביל (עם תקרה)
    const leagues = await League.find({ active: true, scores365CompetitionId: { $ne: null } }).lean();
    const fixturesByLeague = [];
    const queue = [...leagues];
    const worker = async () => {
      while (queue.length) {
        const league = queue.shift();
        try {
          const fixtures = await fetchUpcomingFixtures({ scores365CompetitionId: league.scores365CompetitionId, fromDate: from, toDate: to, includePast: true });
          fixturesByLeague.push({ league, fixtures });
        } catch (e) { /* תחרות שלא ענתה - בלעדיה */ }
      }
    };
    const deadline = new Promise((resolve) => setTimeout(resolve, 15000));
    await Promise.race([Promise.all(Array.from({ length: 6 }, worker)), deadline]);
    queue.length = 0;

    const facts = naming.weekFacts({ from, to, fixturesByLeague: [...fixturesByLeague] });
    const history = await Week.find(leagueFilter(req), 'name season month createdAt').sort({ createdAt: -1 }).limit(40).lean();
    const rules = naming.ruleSuggestions(facts, history);
    const ai = await aiSuggestions({ facts, history: history.slice(0, 25), rules: rules.slice(0, 5), userId: req.authUser?._id });

    const seen = new Set();
    // ההצעה הראשונה של הכללים קודם (היא גם זו שממולאת לבד): מול ההיסטוריה
    // היא פגעה בשם שהמנהל נתן בפועל כמעט בכל שבוע. אחריה ניסוחי ה-AI
    const suggestions = [...rules.slice(0, 1), ...ai.suggestions, ...rules.slice(1)].filter((s) => {
      const key = s.name.replace(/["״׳']/g, '').trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 5);

    res.json({ from, to, month: facts.month, season: facts.season, facts, suggestions, ai: ai.status, windows: options });
  } catch (error) {
    console.error('❌ name-suggestions:', error);
    res.status(500).json({ message: error.message });
  }
});

router.post('/', requireLeagueManager(fromCurrentLeague()), async (req, res) => {
  try {
    const { name, month, season } = req.body;
    
    if (!name) {
      return res.status(400).json({ message: 'Week name is required' });
    }
    
    if (!month) {
      return res.status(400).json({ message: 'Month is required' });
    }
    
    const { mainLeagueId } = require('../services/leagueMigration');
    const week = new Week({ 
      name, 
      month: parseInt(month),
      season: season || '2026-27',
      lockMode: 'match',
      // מנהל זוטר - בליגה שהוא מנהל (נבדק ב-requireLeagueManager). מנהל ראשי -
      // הליגה שבחר (בבקשה או בכותרת), ואחרת הליגה הראשית
      privateLeagueId: req.managerLeagueId
        || (/^[a-f0-9]{24}$/i.test(String(req.body?.privateLeagueId || '')) ? req.body.privateLeagueId : null)
        || req.league?.id
        || await mainLeagueId()
    });
    await week.save();
    
    console.log('Created new week:', week);
    res.status(201).json(week);
  } catch (error) {
    console.error('Error creating week:', error);
    res.status(500).json({ message: error.message });
  }
});

// Update week
router.patch('/:id', requireLeagueManager(fromWeekParam('id')), async (req, res) => {
  try {
    const weekId = req.params.id;
    const { name, month, season } = req.body;
    
    console.log(`Updating week ${weekId} with:`, { name, month, season });
    
    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Week name is required and cannot be empty' });
    }
    
    const updateData = { name: name.trim() };
    if (month !== undefined) updateData.month = parseInt(month);
    if (season) updateData.season = season.trim();
    
    const week = await Week.findByIdAndUpdate(
      weekId,
      updateData,
      { new: true, runValidators: true }
    );
    
    if (!week) {
      console.log('Week not found:', weekId);
      return res.status(404).json({ message: 'Week not found' });
    }
    
    console.log('Week updated successfully:', week);
    res.json(week);
  } catch (error) {
    console.error('Error updating week:', error);
    res.status(500).json({ message: error.message });
  }
});

// Activate week with optional notifications
router.patch('/:id/activate', requireLeagueManager(fromWeekParam('id')), async (req, res) => {
  try {
    const { lockTime, sendNotifications, adminId } = req.body;
    // מנהל זוטר לא שולח הודעות משלו: הודעת הפתיחה האוטומטית בלבד, בלי
    // כותרת, טקסט או תמונה מותאמים
    const custom = req.managerLeagueId ? {} : req.body;
    const { notificationTitle, notificationBody, imageUrl } = custom;
    // ברירת המחדל: כל משחק נסגר בנפרד. 'week' = השיטה הישנה, כל השבוע יחד
    const lockMode = req.body.lockMode === 'week' ? 'week' : 'match';
    
    console.log('📥 Received activation request with:', {
      lockTime,
      sendNotifications,
      notificationTitle: notificationTitle ? `"${notificationTitle}"` : 'undefined',
      notificationBody: notificationBody ? `"${notificationBody}"` : 'undefined',
      imageUrl: imageUrl ? `Base64 (${imageUrl.length} chars)` : 'undefined'
    });
    
    // במצב משחק זמן הנעילה נגזר מהמשחקים; lockTime מהמנהל משמש רק כגיבוי
    // כשלאף משחק אין שעה
    let derived = null;
    if (lockMode === 'match') {
      const { deriveWeekLocks } = require('../services/betLock');
      const wm = await Match.find({ weekId: req.params.id }, 'fullDate').lean();
      derived = deriveWeekLocks({ lockMode, lockTime }, wm);
    }
    if (!lockTime && !derived) {
      return res.status(400).json({ message: 'Lock time is required' });
    }
    
    const week = await Week.findByIdAndUpdate(
      req.params.id,
      {
        active: true,
        locked: false,
        lockMode,
        lockTime: derived ? derived.lockTime : new Date(lockTime),
        firstLockAt: derived ? derived.firstLockAt : new Date(lockTime),
        mccannkeyFinalAt: null
      },
      { new: true }
    );
    
    if (!week) {
      return res.status(404).json({ message: 'Week not found' });
    }
    
    console.log(`✅ Week ${week.name} activated (${lockMode === 'match' ? 'נעילה לפי משחק' : 'נעילת שבוע'}) - first lock ${week.firstLockAt?.toISOString()}, all locked ${week.lockTime?.toISOString()}`);

    // McCannkey מהמר ברקע - בלי לעכב את תשובת ההפעלה (365 יכול להיות איטי)
    setImmediate(() => {
      require('../services/mccannkey').betWeek(week._id)
        .catch((e) => console.error('❌ [mccannkey] אחרי הפעלה:', e.message));
    });
    
    // שלח התראות אם התבקש
    let notificationResult = null;
    if (sendNotifications) {
      console.log('📢 Sending activation notifications...');
      console.log('📢 Parameters:', {
        customTitle: notificationTitle,
        customBody: notificationBody,
        imageUrl: imageUrl ? 'present' : 'none'
      });
      
      // נשמרת גם כהתראה בתוך האפליקציה. באייפון התמונה לא מוצגת בהתראה
      // עצמה - WebKit לא מממש את image - ולכן זו הדרך היחידה שבה מי שעל
      // אייפון בכלל רואה אותה.
      try {
        const InAppNotification = require('../models/InAppNotification');
        await InAppNotification.create({
          title: notificationTitle || '🏆 שבוע חדש הופעל!',
          body: notificationBody || `${week.name} נפתח להימורים!`,
          imageUrl: imageUrl || undefined,
          privateLeagueId: week.privateLeagueId || null
        });
      } catch (e) {
        console.warn('שמירת התראה בתוך האפליקציה נכשלה:', e.message);
      }

      // ברשימת "הודעות שנשלחו" (services/pushTracking)
      const track = require('../services/pushTracking');
      const nid = await track.startSent({
        kind: 'week', title: notificationTitle || '🏆 שבוע חדש הופעל!', body: notificationBody || week.name,
        privateLeagueId: week.privateLeagueId || null, weekId: week._id, sentBy: req.authUser?._id || adminId
      });
      notificationResult = await sendWeekActivationNotification(week, {
        customTitle: notificationTitle,
        customBody: notificationBody,
        imageUrl: imageUrl,
        nid
      });
      await track.finishSent(nid, notificationResult);
      
      console.log('📢 Notification result:', notificationResult);
    } else {
      console.log('⏭️ Skipping notifications (sendNotifications = false)');
    }
    
    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'הפעלת שבוע', `${week.name} (${lockMode === 'match' ? 'נעילה לפי משחק' : `נעילה: ${new Date(week.lockTime).toLocaleString('he-IL')}`})`, { weekId: week._id });
    }

    res.json({
      week,
      notificationResult,
      message: 'Week activated successfully'
    });
  } catch (error) {
    console.error('Error activating week:', error);
    res.status(500).json({ message: error.message });
  }
});

// Deactivate week
router.patch('/:id/deactivate', requireLeagueManager(fromWeekParam('id')), async (req, res) => {
  try {
    const { adminId } = req.body || {};

    const week = await Week.findByIdAndUpdate(
      req.params.id,
      {
        active: false,
        locked: false,
        lockTime: null
      },
      { new: true }
    );

    if (!week) {
      return res.status(404).json({ message: 'Week not found' });
    }

    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'כיבוי שבוע', week.name, { weekId: week._id });
    }

    console.log(`Week ${week.name} deactivated`);
    res.json(week);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete week
router.delete('/:id', requireLeagueManager(fromWeekParam('id')), async (req, res) => {
  try {
    const week = await Week.findById(req.params.id);

    if (!week) {
      return res.status(404).json({ message: 'Week not found' });
    }

    // מנהל זוטר מוחק רק שבוע שעוד אין בו הימורים - לא מוחקים לחברים היסטוריה
    if (req.managerLeagueId) {
      const hasBets = await require('../models/Bet').exists({ weekId: week._id });
      if (hasBets) return res.status(403).json({ message: 'אי אפשר למחוק שבוע שכבר יש בו הימורים' });
    }

    // Audit log before deletion
    const adminId = req.query.adminId;
    if (adminId) {
      logAdminAction(adminId, 'מחיקת שבוע', week.name, { weekId: week._id });
    }

    // Delete all matches for this week
    await Match.deleteMany({ weekId: req.params.id });

    // Delete the week
    await Week.findByIdAndDelete(req.params.id);

    console.log(`Week ${week.name} and its matches deleted`);
    res.json({ message: 'Week deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;