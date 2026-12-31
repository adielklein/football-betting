const express = require('express');
const mongoose = require('mongoose');
const Match = require('../models/Match');
const { sortMatches } = require('../utils/matchOrder');
const Week = require('../models/Week');
const League = require('../models/League');
const { logAdminAction } = require('../services/auditService');
const { requireAdmin } = require('../middleware/requireAdmin');
const { requireLeagueManager, fromWeekParam, fromMatchParam, fromBodyWeek, fromCurrentLeague } = require('../middleware/leagueManager');
const router = express.Router();
// במצב "נעילה לפי משחק" זמני הנעילה של השבוע נגזרים מהמשחקים (services/weekLocks)
const syncLocks = (weekId) => {
  require('../services/weekLocks').syncWeekLocks(weekId)
    .catch((e) => console.warn('⚠️ syncWeekLocks:', e.message));
};

// 🆕 פונקציית עזר לחישוב השנה הנכונה
// year מהלקוח, אם נשלח; near = המועד הקיים של המשחק: עריכה בינואר של משחק
// מדצמבר נשארת בשנה שלו (לפי "השנה עכשיו" היא קפצה שנה קדימה)
const calculateYear = (month, { year, near } = {}) => {
  if (Number.isInteger(year) && year >= 2020 && year <= 2100) return year;
  if (near) {
    const y = near.getFullYear();
    return [y - 1, y, y + 1].sort((a, b) => Math.abs(Date.UTC(a, month - 1, 15) - near) - Math.abs(Date.UTC(b, month - 1, 15) - near))[0];
  }
  const currentMonth = new Date().getMonth() + 1;
  const currentYear = new Date().getFullYear();

  // אם אנחנו בדצמבר והמשחק בינואר - הוסף שנה
  if (currentMonth === 12 && parseInt(month) === 1) {
    return currentYear + 1;
  }
  return currentYear;
};

// יצירת תאריך בשעון ישראל (Asia/Jerusalem) - מטפל גם בשעון קיץ/חורף
const createIsraelDate = (year, month, day, hour, minute) => {
  // יוצרים תאריך UTC זמני
  const tempDate = new Date(Date.UTC(year, month, day, hour, minute));
  // מוצאים את ה-offset של ישראל לתאריך הזה (2 או 3 שעות)
  const israelString = tempDate.toLocaleString('en-US', { timeZone: 'Asia/Jerusalem' });
  const israelDate = new Date(israelString);
  const offsetMs = israelDate.getTime() - tempDate.getTime();
  // מחסירים את ה-offset כדי לקבל UTC שמייצג את השעה הישראלית
  return new Date(tempDate.getTime() - offsetMs);
};

// יומן הסריקה החיה: מה הספק דיווח על כל משחק, אילו התראות יצאו ואילו
// נחסמו. קיים כדי שאפשר יהיה לענות על "למה קיבלתי את ההתראה הזו שוב"
// מתוך מסך הניהול, ולא מלוגים של השרת שנמחקים אחרי כמה ימים
router.get('/live-log', requireAdmin, async (req, res) => {
  try {
    const hours = Math.min(Number(req.query.hours) || 24, 24 * 7);
    const since = new Date(Date.now() - hours * 60 * 60 * 1000);

    // רק משחקים מהשבועות של הליגה שנבחרה בפאנל (בלי ליגה נבחרת - הכל)
    const { leagueWeekIds } = require('../services/leagueScope');
    const inLeague = req.league?.all ? {} : { weekId: { $in: await leagueWeekIds(req) } };
    const matches = await Match.find(
      { 'liveLog.0': { $exists: true }, fullDate: { $gte: since }, ...inLeague },
      'team1 team2 fullDate externalId liveLog'
    ).sort({ fullDate: -1 }).limit(40).lean();

    res.json(
      matches.map((m) => ({
        _id: m._id,
        team1: m.team1,
        team2: m.team2,
        fullDate: m.fullDate,
        externalId: m.externalId,
        entries: (m.liveLog || []).slice().reverse()
      }))
    );
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Get all matches for a week
router.get('/week/:weekId', async (req, res) => {
  try {
    const { weekInScope } = require('../services/leagueScope');
    if (!(await weekInScope(req, req.params.weekId, '_id privateLeagueId'))) return res.json([]);
    // בלי היומן הפנימי של הסריקה החיה - יש לו נתיב משלו למנהל
    const matches = await Match.find({ weekId: req.params.weekId }, '-liveLog -notifiedEvents')
      .populate('leagueId')
      .lean();

    // קודם לפי ליגה, ואז לפי מועד - לא לפי סדר ההוספה (utils/matchOrder.js)
    res.json(sortMatches(matches));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Create new match
router.post('/', requireLeagueManager(fromBodyWeek('weekId')), async (req, res) => {
  try {
    const { weekId, leagueId, league, team1, team2, date, time, odds } = req.body;
    
    // בדיקת שדות חובה
    if (!weekId || !team1 || !team2 || !date || !time) {
      return res.status(400).json({ 
        message: 'חסרים שדות חובה: weekId, team1, team2, date, time' 
      });
    }
    
    // בדיקה שהליגה קיימת
    let validLeagueId = leagueId;
    
    // אם לא סופק leagueId אבל יש league (מפתח ישן), מצא את הליגה
    if (!leagueId && league) {
      const foundLeague = await League.findOne({ key: league });
      if (!foundLeague) {
        return res.status(400).json({ 
          message: `ליגה '${league}' לא נמצאה. צור אותה תחילה.` 
        });
      }
      validLeagueId = foundLeague._id;
    }
    
    if (!validLeagueId) {
      return res.status(400).json({ 
        message: 'חובה לבחור ליגה' 
      });
    }
    
    // וודא שהליגה קיימת
    const leagueExists = await League.findById(validLeagueId);
    if (!leagueExists) {
      return res.status(400).json({ 
        message: 'הליגה שנבחרה לא קיימת במערכת' 
      });
    }
    
    // 🆕 חישוב fullDate עם השנה הנכונה
    const [day, month] = date.split('.');
    const [hour, minute] = time.split(':');
    const year = calculateYear(month, { year: req.body.year });
    const matchFullDate = createIsraelDate(
      year,
      parseInt(month) - 1,
      parseInt(day),
      parseInt(hour),
      parseInt(minute)
    );
    
    const matchData = {
      weekId,
      leagueId: validLeagueId,
      league: leagueExists.key,
      team1,
      team2,
      date,
      time,
      fullDate: matchFullDate
    };

    // 🆕 הוסף יחסים אם סופקו
    if (odds) {
      const oddsData = {};
      if (odds.homeWin && parseFloat(odds.homeWin) >= 1) oddsData.homeWin = parseFloat(odds.homeWin);
      if (odds.draw && parseFloat(odds.draw) >= 1) oddsData.draw = parseFloat(odds.draw);
      if (odds.awayWin && parseFloat(odds.awayWin) >= 1) oddsData.awayWin = parseFloat(odds.awayWin);
      
      // שמור יחסים רק אם יש לפחות ערך אחד
      if (Object.keys(oddsData).length > 0) {
        matchData.odds = oddsData;
      }
    }
    
    const match = new Match(matchData);
    
    await match.save();
    
    // טען את המשחק עם פרטי הליגה
    const populatedMatch = await Match.findById(match._id).populate('leagueId');
    
    console.log('✅ משחק חדש נוצר:', populatedMatch);

    // Audit log
    const { adminId } = req.body;
    if (adminId) {
      logAdminAction(adminId, 'הוספת משחק', `${team1} נגד ${team2} (${date} ${time})`, { matchId: match._id, weekId });
    }

    syncLocks(weekId);
    res.status(201).json(populatedMatch);
    
  } catch (error) {
    console.error('Error creating match:', error);
    res.status(500).json({ message: error.message });
  }
});

// Bulk create matches (for external API import)
router.post('/bulk', requireLeagueManager(fromBodyWeek('weekId')), async (req, res) => {
  try {
    const { weekId, leagueId, league, matches, adminId } = req.body;

    if (!weekId) return res.status(400).json({ message: 'weekId נדרש' });
    if (!Array.isArray(matches) || matches.length === 0) {
      return res.status(400).json({ message: 'matches חייב להיות מערך לא ריק' });
    }
    if (matches.length > 200 || (await Match.countDocuments({ weekId })) + matches.length > 300) {
      return res.status(400).json({ message: 'יותר מדי משחקים לשבוע אחד' });
    }

    let defaultLeagueId = leagueId;
    if (!defaultLeagueId && league) {
      const found = await League.findOne({ key: league });
      if (!found) return res.status(400).json({ message: `ליגה '${league}' לא נמצאה` });
      defaultLeagueId = found._id;
    }

    // ייבוא יכול להגיע מכמה ליגות בבת אחת ("כל הליגות" במסך הייבוא), ולכן
    // לכל משחק מותר לשאת leagueId משלו. ליגה ברמת הבקשה נשארת כברירת מחדל
    // למשחקים שלא נשאו אחת, כדי לא לשבור קריאות קיימות
    const referenced = [
      ...matches.map((m) => m.leagueId).filter(Boolean),
      ...(defaultLeagueId ? [defaultLeagueId] : [])
    ].map(String);

    if (referenced.length === 0) return res.status(400).json({ message: 'חובה לבחור ליגה' });

    const invalid = [...new Set(referenced)].filter((id) => !mongoose.isValidObjectId(id));
    if (invalid.length > 0) {
      return res.status(400).json({ message: `מזהה ליגה לא תקין: ${invalid.join(', ')}` });
    }

    const leagueDocs = await League.find({ _id: { $in: [...new Set(referenced)] } });
    const leagueById = new Map(leagueDocs.map((l) => [String(l._id), l]));

    if (defaultLeagueId && !leagueById.has(String(defaultLeagueId))) {
      return res.status(400).json({ message: 'הליגה שנבחרה לא קיימת' });
    }

    const docs = [];
    const errors = [];

    matches.forEach((m, idx) => {
      if (!m.team1 || !m.team2 || !m.date || !m.time) {
        errors.push({ index: idx, message: 'חסרים שדות חובה (team1/team2/date/time)' });
        return;
      }

      const matchLeague = leagueById.get(String(m.leagueId || defaultLeagueId));
      if (!matchLeague) {
        errors.push({ index: idx, message: 'הליגה של המשחק לא קיימת' });
        return;
      }

      const [day, month] = String(m.date).split('.');
      const [hour, minute] = String(m.time).split(':');
      if (!day || !month || !hour || !minute) {
        errors.push({ index: idx, message: 'פורמט תאריך/שעה לא תקין' });
        return;
      }

      const year = calculateYear(month);
      const fullDate = createIsraelDate(
        year,
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute)
      );

      const data = {
        weekId,
        leagueId: matchLeague._id,
        league: matchLeague.key,
        team1: m.team1,
        team2: m.team2,
        date: m.date,
        time: m.time,
        fullDate
      };

      // שמירת מזהה חיצוני לעדכון תוצאות אוטומטי
      if (m.externalId) data.externalId = String(m.externalId);
      if (m.externalProvider) data.externalProvider = String(m.externalProvider);

      // סמל ומזהה הקבוצה כפי שהספק החזיר אותם, כדי שלא נחפש אותם שוב במקום אחר
      if (m.round) data.round = String(m.round).slice(0, 40);
      if (m.team1LogoUrl) data.team1LogoUrl = String(m.team1LogoUrl);
      if (m.team2LogoUrl) data.team2LogoUrl = String(m.team2LogoUrl);
      if (m.team1ExternalId) data.team1ExternalId = String(m.team1ExternalId);
      if (m.team2ExternalId) data.team2ExternalId = String(m.team2ExternalId);
      const hex = (c) => (/^#[0-9A-Fa-f]{6}$/.test(String(c || '')) ? String(c).toUpperCase() : null);
      if (hex(m.team1Color)) data.team1Color = hex(m.team1Color);
      if (hex(m.team2Color)) data.team2Color = hex(m.team2Color);

      if (m.odds) {
        const oddsData = {};
        if (m.odds.homeWin && parseFloat(m.odds.homeWin) >= 1) oddsData.homeWin = parseFloat(m.odds.homeWin);
        if (m.odds.draw && parseFloat(m.odds.draw) >= 1) oddsData.draw = parseFloat(m.odds.draw);
        if (m.odds.awayWin && parseFloat(m.odds.awayWin) >= 1) oddsData.awayWin = parseFloat(m.odds.awayWin);
        if (Object.keys(oddsData).length > 0) data.odds = oddsData;
      }

      docs.push(data);
    });

    // סינון כפילויות מול מה שכבר בשבוע, ובתוך הבקשה עצמה.
    //
    // insertMany הכניס עד עכשיו כל מה שנשלח, ולכן ייבוא של אותה ליגה פעמיים -
    // למשל סרייה א' ואז "כל הליגות" - יצר שני מסמכים לאותו משחק. זה לא רק
    // כפילות במסך: כל עותק סורק בנפרד ושולח התראות משלו, וגם הניקוד נספר
    // פעמיים.
    //
    // שני מפתחות: המזהה החיצוני כשיש, ושמות הקבוצות + התאריך למשחקים
    // שנוספו ידנית ואין להם מזהה.
    const existing = await Match.find({ weekId }, 'externalId team1 team2 date').lean();

    const pairKey = (m) => `${String(m.team1).trim()}|${String(m.team2).trim()}|${m.date}`;
    const takenExternal = new Set(existing.map((m) => m.externalId).filter(Boolean).map(String));
    const takenPairs = new Set(existing.map(pairKey));

    const fresh = [];
    const duplicates = [];

    for (const d of docs) {
      const externalKey = d.externalId ? String(d.externalId) : null;
      if ((externalKey && takenExternal.has(externalKey)) || takenPairs.has(pairKey(d))) {
        duplicates.push(`${d.team1} - ${d.team2}`);
        continue;
      }
      if (externalKey) takenExternal.add(externalKey);
      takenPairs.add(pairKey(d));
      fresh.push(d);
    }

    if (fresh.length === 0) {
      return res.status(400).json({
        message: duplicates.length > 0
          ? `כל המשחקים שנבחרו כבר קיימים בשבוע (${duplicates.length})`
          : 'אין משחקים תקינים להוספה',
        duplicates,
        errors
      });
    }

    const inserted = await Match.insertMany(fresh);
    const populated = await Match.find({ _id: { $in: inserted.map((d) => d._id) } })
      .populate('leagueId');

    if (adminId) {
      const usedLeagues = [...new Set(fresh.map((d) => String(d.leagueId)))];
      const summary = usedLeagues.length === 1
        ? `${inserted.length} משחקים בליגת ${leagueById.get(usedLeagues[0]).name}`
        : `${inserted.length} משחקים ב-${usedLeagues.length} ליגות`;
      logAdminAction(adminId, 'ייבוא משחקים מ-API', summary, {
        weekId,
        leagueIds: usedLeagues,
        count: inserted.length
      });
    }

    syncLocks(weekId);
    res.status(201).json({ created: populated.length, matches: populated, duplicates, errors });

    // ערוצי שידור למשחקים החדשים - ברקע, אחרי שהתשובה כבר יצאה
    const fromProvider = inserted.filter((m) => m.externalProvider === '365scores' && m.externalId);
    if (fromProvider.length > 0) {
      require('../services/tvChannels').syncTvForMatches(fromProvider)
        .catch((e) => console.warn('📺 [TV] import sync failed:', e.message));
    }
  } catch (error) {
    console.error('Error bulk creating matches:', error);
    res.status(500).json({ message: error.message });
  }
});

// Update match details
router.patch('/:id', requireLeagueManager(fromMatchParam('id')), async (req, res) => {
  try {
    const { leagueId, team1, team2, date, time, odds, adminId } = req.body;

    // קבל את המשחק הנוכחי
    const currentMatch = await Match.findById(req.params.id);
    if (!currentMatch) {
      return res.status(404).json({ message: 'Match not found' });
    }
    
    // מנהל ליגה לא מזיז מועד של משחק שכבר התחיל: זה היה פותח אותו מחדש להימורים
    const moved = (date !== undefined && date !== currentMatch.date) || (time !== undefined && time !== currentMatch.time);
    if (req.managerLeagueId && moved && currentMatch.fullDate && new Date(currentMatch.fullDate) <= new Date()) {
      return res.status(403).json({ message: 'המשחק כבר התחיל, אי אפשר לשנות לו מועד. אפשר לפנות למנהל הראשי' });
    }

    // בנה אובייקט עדכון רק עם השדות שנשלחו
    const updateData = {};
    
    if (leagueId !== undefined) {
      // וודא שהליגה קיימת
      const leagueExists = await League.findById(leagueId);
      if (!leagueExists) {
        return res.status(400).json({ 
          message: 'הליגה שנבחרה לא קיימת במערכת' 
        });
      }
      updateData.leagueId = leagueId;
      updateData.league = leagueExists.key;
    }
    
    if (team1 !== undefined) updateData.team1 = team1;
    if (team2 !== undefined) updateData.team2 = team2;
    if (date !== undefined) updateData.date = date;
    if (time !== undefined) updateData.time = time;
    // ⏳ המנהל קובע אם יש הארכה בתיקו: true / false / null (לפי 365)
    if (req.body.etOverride !== undefined) updateData['et.override'] = typeof req.body.etOverride === 'boolean' ? req.body.etOverride : null;
    
    // 🆕 עדכון יחסים
    let unsetOdds = false;
    if (odds !== undefined) {
      if (odds === null || ((!odds.homeWin || odds.homeWin === '') && (!odds.draw || odds.draw === '') && (!odds.awayWin || odds.awayWin === ''))) {
        // סמן למחיקה
        unsetOdds = true;
      } else {
        const oddsData = {};
        if (odds.homeWin && parseFloat(odds.homeWin) >= 1) oddsData.homeWin = parseFloat(odds.homeWin);
        if (odds.draw && parseFloat(odds.draw) >= 1) oddsData.draw = parseFloat(odds.draw);
        if (odds.awayWin && parseFloat(odds.awayWin) >= 1) oddsData.awayWin = parseFloat(odds.awayWin);
        
        if (Object.keys(oddsData).length > 0) {
          updateData.odds = oddsData;
        }
      }
    }
    
    // 🆕 אם עדכנו תאריך או שעה - חשב מחדש את fullDate
    if (date !== undefined || time !== undefined) {
      const finalDate = date || currentMatch.date;
      const finalTime = time || currentMatch.time;
      
      const [day, month] = finalDate.split('.');
      const [hour, minute] = finalTime.split(':');
      const year = calculateYear(month, { year: req.body.year, near: currentMatch.fullDate ? new Date(currentMatch.fullDate) : null });
      
      updateData.fullDate = createIsraelDate(
        year,
        parseInt(month) - 1,
        parseInt(day),
        parseInt(hour),
        parseInt(minute)
      );
    }
    
    // בצע עדכון - הפרד בין $set ו-$unset
    const updateQuery = { $set: updateData };
    if (unsetOdds) {
      updateQuery.$unset = { odds: 1 };
    }
    
    // בצע עדכון
    const match = await Match.findByIdAndUpdate(
      req.params.id,
      updateQuery,
      { returnDocument: 'after', runValidators: true }
    ).populate('leagueId');
    
    console.log('✏️ משחק עודכן:', match);

    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'עריכת משחק', `${match.team1} נגד ${match.team2}`, { matchId: match._id });
    }

    if (match) syncLocks(match.weekId);
    res.json(match);

  } catch (error) {
    console.error('Error updating match:', error);
    res.status(500).json({ message: error.message });
  }
});

// Update match result
router.patch('/:id/result', requireLeagueManager(fromMatchParam('id')), async (req, res) => {
  try {
    const { team1Goals, team2Goals, adminId } = req.body;

    // התוצאה בסוף ההארכה: מה שהמנהל הזין, ואם לא הזין - מה שכבר היה. ידני =
    // הסנכרון האוטומטי לא ידרוס את התיקון
    const result = { team1Goals: parseInt(team1Goals), team2Goals: parseInt(team2Goals) };
    const goal = (v) => (/^\d{1,2}$/.test(String(v ?? '')) ? Number(v) : null);
    const f = req.body.finalScore;
    if (f && goal(f.team1Goals) != null && goal(f.team2Goals) != null) {
      if (goal(f.team1Goals) < result.team1Goals || goal(f.team2Goals) < result.team2Goals) {
        return res.status(400).json({ message: 'התוצאה בסוף ההארכה לא יכולה להיות נמוכה מתוצאת 90 הדקות' });
      }
      result.finalScore = { team1Goals: goal(f.team1Goals), team2Goals: goal(f.team2Goals) };
    } else if (f === undefined) {
      const prev = (await Match.findById(req.params.id, 'result').lean())?.result?.finalScore;
      if (prev && prev.team1Goals >= result.team1Goals && prev.team2Goals >= result.team2Goals) result.finalScore = prev;
    }
    const match = await Match.findByIdAndUpdate(
      req.params.id,
      { $set: { result, resultSource: 'manual', resultUpdatedAt: new Date() } },
      { returnDocument: 'after' }
    ).populate('leagueId');

    if (!match) {
      return res.status(404).json({ message: 'Match not found' });
    }

    // Audit log
    if (adminId) {
      logAdminAction(adminId, 'עדכון תוצאה', `${match.team1} ${team1Goals} - ${team2Goals} ${match.team2}`, { matchId: match._id });
    }

    res.json(match);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Delete match result
router.delete('/:id/result', requireLeagueManager(fromMatchParam('id')), async (req, res) => {
  try {
    const match = await Match.findByIdAndUpdate(
      req.params.id,
      {
        $unset: { result: 1 }
      },
      { returnDocument: 'after' }
    ).populate('leagueId');

    if (!match) {
      return res.status(404).json({ message: 'Match not found' });
    }

    // Audit log
    const adminId = req.query.adminId;
    if (adminId) {
      logAdminAction(adminId, 'מחיקת תוצאה', `${match.team1} נגד ${match.team2}`, { matchId: match._id });
    }

    console.log('🗑️ תוצאת משחק נמחקה:', match._id);
    res.json({ message: 'Result deleted successfully', match });
  } catch (error) {
    console.error('Error deleting match result:', error);
    res.status(500).json({ message: error.message });
  }
});

// Delete match
router.delete('/:id', requireLeagueManager(fromMatchParam('id')), async (req, res) => {
  try {
    const match = await Match.findById(req.params.id);
    if (!match) {
      return res.status(404).json({ message: 'Match not found' });
    }

    // Audit log before deletion
    const adminId = req.query.adminId;
    if (adminId) {
      logAdminAction(adminId, 'מחיקת משחק', `${match.team1} נגד ${match.team2}`, { matchId: match._id });
    }

    await Match.findByIdAndDelete(req.params.id);
    syncLocks(match.weekId);
    res.json({ message: 'Match deleted' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;