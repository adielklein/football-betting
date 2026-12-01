import React, { useState, useEffect, useMemo, useRef } from 'react';
import { scoreFieldProps } from '../../services/scoreInput';
import { useLocation, useNavigate } from 'react-router-dom';
import TeamLogo from '../TeamLogo';
import TeamShirt, { resultState } from '../TeamShirt';
import { shirtsForMatch } from '../../data/kits';
import LeagueLogo from '../LeagueLogo';
import ImportMatchesModal from './ImportMatchesModal';
import WeekPicker from './WeekPicker';
import GroupedPicker from '../GroupedPicker';
import { leaguePickerGroups } from '../../utils/leagueGroups';
import { toast } from '../../services/toast';
import Score from '../Score';
import { textOn } from '../../services/readableColor';
import TvChannels from '../TvChannels';
import WeekStepper from './WeekStepper';
import { fetchWeekStatus, syncResults, recalcSilently, nudgePending } from '../../services/weekActions';
import { API_URL as API_BASE } from '../../config';

// אותה קביעה כמו בכל שאר המסכים. קודם זה הסתמך על משתנה סביבה של CRA,
// והנפילה לברירת המחדל הייתה localhost - כלומר מסך ניהול השבועות היה
// מתנתק לגמרי בייצור אם המשתנה לא היה מוגדר בדיוק בשם הזה.
const API_URL = API_BASE;

// תוצאה תקינה: מספר שלם 0-20. שדה ריק אינו 0 - כך לא נשמרת בטעות תוצאה
// 0:0 (או 2:0 כשמילאו רק צד אחד)
const isGoals = (v) => /^\d{1,2}$/.test(String(v ?? '').trim()) && Number(v) <= 20;

function WeeksManagement({ selectedWeek: parentSelectedWeek, onWeekSelect, user }) {
  const [weeks, setWeeks] = useState([]);
  const [selectedWeek, setSelectedWeek] = useState(null);
  const [matches, setMatches] = useState([]);
  const [newWeek, setNewWeek] = useState({ name: '', month: '', season: '2026-27' });
  const [newMatch, setNewMatch] = useState({ leagueId: '', team1: '', team2: '', date: '', time: '', oddsHome: '', oddsDraw: '', oddsAway: '' });
  const [editingMatch, setEditingMatch] = useState({});
  const [editingWeek, setEditingWeek] = useState(null);
  const [leagues, setLeagues] = useState([]);
  const [loadingLeagues, setLoadingLeagues] = useState(false);
  const [editingMatchDetails, setEditingMatchDetails] = useState(null);
  const [showActivationDialog, setShowActivationDialog] = useState(false);
  const [sendPushNotifications, setSendPushNotifications] = useState(true);
  // נעילה לפי משחק (ברירת מחדל): כל משחק נסגר בשעת הפתיחה שלו. כבוי = כל השבוע
  // נסגר יחד עם המשחק הראשון, כמו פעם
  const [lockPerMatch, setLockPerMatch] = useState(true);
  const [notificationImage, setNotificationImage] = useState(null);
  const [customNotificationTitle, setCustomNotificationTitle] = useState("");
  const [customNotificationBody, setCustomNotificationBody] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [createWeekOpen, setCreateWeekOpen] = useState(false);
  const [addMatchOpen, setAddMatchOpen] = useState(false);
  const [matchListOpen, setMatchListOpen] = useState(true);
  const [showImportModal, setShowImportModal] = useState(false);
  const [syncingResults, setSyncingResults] = useState(false);
  const [syncingOdds, setSyncingOdds] = useState(false);
  const [syncingTv, setSyncingTv] = useState(false);
  // תפריט "עוד" של השבוע (עריכת שם, מחיקה) - הרחק מהכפתורים היומיומיים
  const [weekMenuOpen, setWeekMenuOpen] = useState(false);
  const weekMenuRef = useRef(null);
  useEffect(() => {
    if (!weekMenuOpen) return undefined;
    const close = (e) => { if (!weekMenuRef.current?.contains(e.target)) setWeekMenuOpen(false); };
    const onKey = (e) => { if (e.key === 'Escape') setWeekMenuOpen(false); };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', onKey); };
  }, [weekMenuOpen]);

  // אותה חלוקה שבמסך הייבוא: ליגות, גביעים, אירופאיות, נבחרות
  const leagueGroups = useMemo(() => leaguePickerGroups(leagues), [leagues]);

  // ── קישורים ממסך "היום" ─────────────────────────────────────────
  // ‎?week=<id>&step=<matches|activate|results|close>  או  ‎?create=1
  // השבוע נבחר, ואחרי שהמשחקים שלו נטענו - מגיעים לשלב. אז הכתובת מתנקה,
  // כדי שרענון לא יחזור על הפעולה (למשל יפתח שוב את חלון ההפעלה).
  const location = useLocation();
  const navigate = useNavigate();
  const focus = useMemo(() => {
    const q = new URLSearchParams(location.search);
    return { weekId: q.get('week'), step: q.get('step'), create: q.get('create') === '1' };
  }, [location.search]);
  const focusRef = useRef(focus);
  focusRef.current = focus;

  // רק הטעינה האחרונה כותבת למסך. כשמגיעים מקישור נטענים שני שבועות כמעט
  // יחד (ברירת המחדל והמבוקש), ואחרת זה שחוזר אחרון קובע אילו משחקים יוצגו
  const loadSeq = useRef(0);
  const [loadedWeekId, setLoadedWeekId] = useState(null);

  // מצב השבוע לפס השלבים - מהשרת, אותו חישוב של מסך "היום"
  const [weekStatus, setWeekStatus] = useState(null);
  const [stepBusy, setStepBusy] = useState(null);
  const refreshStatus = async (weekId) => {
    try {
      const st = await fetchWeekStatus(weekId);
      setWeekStatus((prev) => (st.weekId === weekId ? st : prev));
    } catch (err) {
      console.warn('week status unavailable:', err.message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // סנכרון עם השבוע הנבחר מהאב
  useEffect(() => {
    if (parentSelectedWeek && parentSelectedWeek._id !== selectedWeek?._id) {
      setSelectedWeek(parentSelectedWeek);
      loadWeekData(parentSelectedWeek._id);
    }
  }, [parentSelectedWeek]);

  const loadData = async () => {
    await loadWeeks();
    await loadLeagues();
  };

  const loadWeeks = async () => {
    try {
      const response = await fetch(`${API_URL}/weeks`);
      if (!response.ok) throw new Error('Failed to fetch weeks');
      
      const data = await response.json();
      const reversedWeeks = data.reverse();
      setWeeks(reversedWeeks);
      
      // הגענו מקישור לשבוע מסוים - הוא נבחר, ולא ברירת המחדל
      const wanted = focusRef.current.weekId && reversedWeeks.find((w) => w._id === focusRef.current.weekId);
      if (wanted) {
        handleSelectWeek(wanted);
      // בחר את השבוע האחרון (החדש ביותר) כבררת מחדל
      } else if (reversedWeeks.length > 0 && !selectedWeek) {
        // השבוע שנבחר במסך הניהול (גם אחרי רענון), ואם אין - החדש ביותר
        const latestWeek = (parentSelectedWeek && reversedWeeks.find((w) => w._id === parentSelectedWeek._id)) || reversedWeeks[0];
        setSelectedWeek(latestWeek);
        if (onWeekSelect) {
          onWeekSelect(latestWeek);
        }
        loadWeekData(latestWeek._id);
      }
    } catch (error) {
      console.error('Error loading weeks:', error);
      toast.error('שגיאה בטעינת השבועות');
    }
  };

  const loadLeagues = async () => {
    setLoadingLeagues(true);
    try {
      const response = await fetch(`${API_URL}/leagues`);
      if (!response.ok) throw new Error('Failed to fetch leagues');
      
      const data = await response.json();
      setLeagues(data);
      
      if (data.length > 0 && !newMatch.leagueId) {
        setNewMatch(prev => ({ ...prev, leagueId: data[0]._id }));
      }
    } catch (error) {
      console.error('Error loading leagues:', error);
      setLeagues([]);
    } finally {
      setLoadingLeagues(false);
    }
  };

  const loadWeekData = async (weekId) => {
    const seq = ++loadSeq.current;
    try {
      const response = await fetch(`${API_URL}/matches/week/${weekId}`);
      if (!response.ok) throw new Error('Failed to fetch matches');
      
      const data = await response.json();
      if (seq !== loadSeq.current) return; // נבחר בינתיים שבוע אחר
      setMatches(data);
      setLoadedWeekId(weekId);
      refreshStatus(weekId);
      
      const initEditingState = {};
      data.forEach(match => {
        if (match.result) {
          initEditingState[match._id] = {
            team1Goals: match.result.team1Goals?.toString() || '',
            team2Goals: match.result.team2Goals?.toString() || ''
          };
        }
      });
      setEditingMatch(initEditingState);
    } catch (error) {
      console.error('Error loading matches:', error);
      if (seq !== loadSeq.current) return;
      setMatches([]);
    }
  };

  const handleSelectWeek = async (week) => {
    setSelectedWeek(week);

    if (onWeekSelect) {
      onWeekSelect(week);
    }
    
    if (week._id) {
      await loadWeekData(week._id);
    } else {
      setMatches([]);
    }
  };

  const scrollToId = (elementId) => {
    setTimeout(() => {
      document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  // מעבר לשלב: פותח את החלק הרלוונטי במסך וגולל אליו
  const goStep = (step) => {
    if (step === 'matches') {
      setAddMatchOpen(true);
      scrollToId('add-match-section');
    } else if (step === 'activate') {
      if (selectedWeek && !selectedWeek.active && !selectedWeek.locked && matches.length > 0) activateWeek();
      else scrollToId('week-actions');
    } else if (step === 'results') {
      if (matches.length === 0) return goStep('matches');
      setMatchListOpen(true);
      scrollToId('matches-section');
    } else {
      scrollToId('week-stepper');
    }
    return undefined;
  };

  // שבוע מקישור, כשהמסך כבר טעון (הטעינה הראשונה מטופלת ב-loadWeeks)
  useEffect(() => {
    if (!focus.weekId || weeks.length === 0 || selectedWeek?._id === focus.weekId) return;
    const target = weeks.find((w) => w._id === focus.weekId);
    if (target) handleSelectWeek(target);
  }, [focus.weekId, weeks]);

  // והשלב - רק אחרי שהמשחקים של השבוע המבוקש נטענו
  useEffect(() => {
    if (focus.create) {
      setCreateWeekOpen(true);
      scrollToId('create-week-section');
      navigate('/admin/week', { replace: true });
      return;
    }
    if (!focus.weekId || selectedWeek?._id !== focus.weekId || loadedWeekId !== focus.weekId) return;
    goStep(focus.step || 'close');
    navigate('/admin/week', { replace: true });
  }, [focus.create, focus.weekId, focus.step, selectedWeek?._id, loadedWeekId]);

  // שינוי מצב השבוע (הפעלה, כיבוי, נעילה) מרענן את פס השלבים
  useEffect(() => {
    if (selectedWeek?._id) refreshStatus(selectedWeek._id);
  }, [selectedWeek?._id, selectedWeek?.active, selectedWeek?.locked, selectedWeek?.lockTime]);

  // כפתורי הפעולה שמתחת לפס השלבים - אותן פעולות של מסך "היום"
  const onStepAction = async (a) => {
    if (a.type === 'goto') return goStep(a.step);
    const key = `${a.type}:${a.weekId || ''}`;
    let task = null;
    let done = null;
    if (a.type === 'nudge') {
      if (!window.confirm(`לשלוח תזכורת ל-${a.count} שחקנים שעוד לא סיימו להמר?`)) return undefined;
      task = () => nudgePending(a.weekId);
      done = (r) => `נשלח ל-${r.users ?? 0} שחקנים`;
    } else if (a.type === 'sync') {
      task = () => syncResults(a.weekId);
      done = (r) => (r.updated > 0 ? `עודכנו ${r.updated} תוצאות והניקוד חושב${r.flipped?.length ? ` · ${r.flipped.length} בסדר הפוך תוקנו` : ''}` : `אין תוצאות חדשות (${r.notFinished || 0} עוד לא הסתיימו)`);
    } else if (a.type === 'recalc') {
      if (!window.confirm('לחשב מחדש את הניקוד של השבוע לפי התוצאות השמורות? לא נשלחות התראות.')) return undefined;
      task = () => recalcSilently(a.weekId);
      done = () => 'הניקוד חושב מחדש';
    }
    if (!task) return undefined;
    setStepBusy(key);
    try {
      const r = await task();
      toast.success(done(r));
      await loadWeekData(a.weekId);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setStepBusy(null);
    }
    return undefined;
  };

  const handleEditWeek = async (weekId, name, month, season) => {
    if (!name || !name.trim()) {
      toast.warning('שם השבוע חובה');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/weeks/${weekId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          name: name.trim(), 
          month: parseInt(month),
          season: season || '2025-26'
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update week');
      }

      const updatedWeek = await response.json();
      
      setWeeks(prevWeeks => 
        prevWeeks.map(w => w._id === weekId ? updatedWeek : w)
      );
      
      if (selectedWeek && selectedWeek._id === weekId) {
        setSelectedWeek(updatedWeek);
        if (onWeekSelect) {
          onWeekSelect(updatedWeek);
        }
      }
      
      setEditingWeek(null);
      toast.success('השבוע עודכן בהצלחה!');
    } catch (error) {
      console.error('Error updating week:', error);
      toast.error('שגיאה בעדכון השבוע: ' + error.message);
    }
  };

  const createWeek = async () => {
    if (!newWeek.name) {
      toast.warning('יש להזין שם לשבוע');
      return;
    }
    if (!newWeek.month) {
      toast.warning('יש לבחור חודש');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/weeks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newWeek)
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to create week');
      }

      const created = await response.json();
      setNewWeek({ name: '', month: '', season: '2026-27' });
      await loadWeeks();

      // עוברים מיד לשבוע החדש ופותחים את "הוסף משחק", כדי שאפשר יהיה
      // להתחיל להוסיף לו משחקים בלי לחפש אותו קודם ברשימת השבועות
      if (created && created._id) {
        await handleSelectWeek(created);
        setCreateWeekOpen(false);
        setAddMatchOpen(true);
        setTimeout(() => {
          document.getElementById('add-match-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 50);
      }
      toast.success('שבוע חדש נוצר בהצלחה!');
    } catch (error) {
      console.error('Error creating week:', error);
      toast.error('שגיאה ביצירת השבוע: ' + error.message);
    }
  };

  const deactivateWeek = async () => {
    if (!selectedWeek || !selectedWeek._id) {
      toast.warning('יש לבחור שבוע קודם');
      return;
    }

    if (window.confirm(`האם אתה בטוח שברצונך לכבות את "${selectedWeek.name}"?`)) {
      try {
        const response = await fetch(`${API_URL}/weeks/${selectedWeek._id}/deactivate`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adminId: user?.id })
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Failed to deactivate week');
        }

        toast.success('השבוע כובה בהצלחה. עכשיו אתה יכול לערוך אותו.');
        await loadData();
      } catch (error) {
        console.error('שגיאה בכיבוי שבוע:', error);
        toast.error('שגיאה בכיבוי השבוע: ' + error.message);
      }
    }
  };

  const deleteWeek = async () => {
    if (!selectedWeek || !selectedWeek._id) {
      toast.warning('יש לבחור שבוע קודם');
      return;
    }

    const n = selectedWeek._id === loadedWeekId ? matches.length : null;
    const what = n === null ? 'כל המשחקים וההימורים של השבוע' : `${n} משחקים וכל ההימורים עליהם`;
    if (window.confirm(`למחוק את "${selectedWeek.name}"?\n\nיימחקו גם ${what}, והניקוד של השבוע יירד מהטבלה.\nאי אפשר לבטל את הפעולה.`)) {
      try {
        const response = await fetch(`${API_URL}/weeks/${selectedWeek._id}?adminId=${user?.id}`, {
          method: 'DELETE'
        });

        if (!response.ok) throw new Error('Failed to delete week');

        toast.success('השבוע נמחק בהצלחה');
        setSelectedWeek(null);
        setMatches([]);
        await loadWeeks();
        
        if (onWeekSelect) {
          onWeekSelect(null);
        }
      } catch (error) {
        console.error('שגיאה במחיקת שבוע:', error);
        toast.error('שגיאה במחיקת השבוע');
      }
    }
  };

  const findEarliestMatch = (matches) => {
    if (!matches || matches.length === 0) return null;
    
    return matches.reduce((earliest, match) => {
      let currentDate, earliestDate;
      
      if (match.fullDate) {
        currentDate = new Date(match.fullDate);
      } else {
        const [currentDay, currentMonth] = match.date.split('.');
        const [currentHour, currentMinute] = match.time.split(':');
        
        const now = new Date();
        const currentYear = now.getFullYear();
        const nowMonth = now.getMonth() + 1;
        
        let year = currentYear;
        if (nowMonth === 12 && parseInt(currentMonth) === 1) {
          year = currentYear + 1;
        }
        
        currentDate = new Date(
          year,
          parseInt(currentMonth) - 1,
          parseInt(currentDay),
          parseInt(currentHour),
          parseInt(currentMinute)
        );
      }
      
      if (earliest.fullDate) {
        earliestDate = new Date(earliest.fullDate);
      } else {
        const [earliestDay, earliestMonth] = earliest.date.split('.');
        const [earliestHour, earliestMinute] = earliest.time.split(':');
        
        const now = new Date();
        const currentYear = now.getFullYear();
        const nowMonth = now.getMonth() + 1;
        
        let year = currentYear;
        if (nowMonth === 12 && parseInt(earliestMonth) === 1) {
          year = currentYear + 1;
        }
        
        earliestDate = new Date(
          year,
          parseInt(earliestMonth) - 1,
          parseInt(earliestDay),
          parseInt(earliestHour),
          parseInt(earliestMinute)
        );
      }

      return currentDate < earliestDate ? match : earliest;
    });
  };

  const activateWeek = async () => {
    if (!selectedWeek || !selectedWeek._id || matches.length === 0) {
      toast.warning('יש להוסיף משחקים לפני הפעלת השבוע');
      return;
    }

    // חשב הודעה ברירת מחדל
    const earliest = findEarliestMatch(matches);
    if (earliest) {
      const [d, m] = earliest.date.split('.');
      const [h, min] = earliest.time.split(':');
      const ft = `${d.padStart(2, '0')}/${m.padStart(2, '0')} ${h.padStart(2, '0')}:${min.padStart(2, '0')}`;
      setCustomNotificationTitle(`⚽ ${selectedWeek.name} פתוח להימורים!`);
      setCustomNotificationBody(lockPerMatch ? `🔒 כל משחק נסגר כשהוא מתחיל. הראשון: ${ft}` : `🔒 נעילה: ${ft}`);
    }
    setShowActivationDialog(true);
  };

  // ✅ FIXED: העלאת תמונה ל-ImgBB - שימוש ב-URLSearchParams במקום FormData
  const uploadToImgBB = async (base64Image) => {
    try {
      console.log('📤 [ImgBB] Uploading image...');
      setUploadingImage(true);
      
      // הסר את הפרפיקס data:image/...;base64,
      const base64Data = base64Image.split(',')[1];
      
      // בדיקת גודל - ImgBB מגביל ל-32MB
      const sizeInBytes = Math.ceil(base64Data.length * 3 / 4);
      console.log('📏 [ImgBB] Image size:', Math.round(sizeInBytes / 1024), 'KB');
      
      if (sizeInBytes > 32 * 1024 * 1024) {
        throw new Error('התמונה גדולה מדי עבור ImgBB (מקסימום 32MB)');
      }

      // שליחה בפורמט URL-encoded (יותר תואם ל-ImgBB)
      const params = new URLSearchParams();
      params.append('image', base64Data);
      
      const response = await fetch('https://api.imgbb.com/1/upload?key=1a014d8671ac8ec11d4a39ceed362557', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params
      });
      
      const data = await response.json();
      console.log('📋 [ImgBB] Response:', JSON.stringify(data));
      
      if (!response.ok || !data.success) {
        const errorMsg = data.error?.message || data.error || `HTTP ${response.status}`;
        console.error('❌ [ImgBB] Server error:', errorMsg);
        throw new Error(`ImgBB error: ${errorMsg}`);
      }
      
      console.log('✅ [ImgBB] Image uploaded successfully:', data.data.url);
      return data.data.url;
    } catch (error) {
      console.error('❌ [ImgBB] Upload failed:', error);
      throw error;
    } finally {
      setUploadingImage(false);
    }
  };

  const confirmActivateWeek = async () => {
    try {
      const earliestMatch = findEarliestMatch(matches);
      
      if (!earliestMatch || !earliestMatch.date || !earliestMatch.time) {
        toast.error('לא נמצא משחק תקין עם תאריך ושעה');
        return;
      }

      console.log('🏆 המשחק הכי מוקדם:', `${earliestMatch.team1} נגד ${earliestMatch.team2}`);
      console.log('📅 תאריך המשחק המוקדם:', earliestMatch.date);
      console.log('🕐 שעת המשחק המוקדם:', earliestMatch.time);
      
      let lockTime;
      
      if (earliestMatch.fullDate) {
        lockTime = new Date(earliestMatch.fullDate);
        console.log('✅ משתמש ב-fullDate מהשרת:', lockTime);
      } else {
        console.log('⚠️ אין fullDate, מחשב בעצמי');
        const [day, month] = earliestMatch.date.split('.');
        const [hour, minute] = earliestMatch.time.split(':');
        
        const currentDate = new Date();
        const currentYear = currentDate.getFullYear();
        const currentMonth = currentDate.getMonth() + 1;
        
        let year = currentYear;
        if (currentMonth === 12 && parseInt(month) === 1) {
          year = currentYear + 1;
        }
        
        lockTime = new Date(year, parseInt(month) - 1, parseInt(day), parseInt(hour), parseInt(minute));
      }

      const lockTimeISO = lockTime.toISOString();

      // ✅ העלאת תמונה ל-ImgBB אם קיימת
      let imageUrl = null;
      if (notificationImage) {
        try {
          console.log('🖼️ Uploading notification image to ImgBB...');
          imageUrl = await uploadToImgBB(notificationImage);
          console.log('✅ Image URL ready:', imageUrl);
        } catch (error) {
          console.error('❌ Failed to upload image:', error);
          if (!window.confirm('שגיאה בהעלאת התמונה. להמשיך ללא תמונה?')) {
            return;
          }
        }
      }

      console.log('🔒 זמן נעילה (ישראל):', lockTime.toLocaleString('he-IL'));
      console.log('📤 נשלח לשרת (UTC):', lockTimeISO);
      console.log('💬 כותרת:', customNotificationTitle);
      console.log('💬 תוכן:', customNotificationBody);
      console.log('🖼️ תמונה:', imageUrl || 'ללא תמונה');

      const response = await fetch(`${API_URL}/weeks/${selectedWeek._id}/activate`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          lockTime: lockTimeISO,
          lockMode: lockPerMatch ? 'match' : 'week',
          sendNotifications: sendPushNotifications,
          notificationTitle: customNotificationTitle,
          notificationBody: customNotificationBody,
          imageUrl: imageUrl || undefined,
          adminId: user?.id
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to activate week');
      }

      const result = await response.json();

      let successMessage = 'השבוע הופעל בהצלחה! הוא ינעל אוטומטית בזמן המשחק הראשון.';
      
      if (sendPushNotifications) {
        const notificationMessage = `${customNotificationTitle}\n${customNotificationBody}`;
        successMessage += `\n\n💬 תוכן ההודעה:\n"${notificationMessage}"`;
        
        if (imageUrl) {
          successMessage += `\n🖼️ עם תמונה מצורפת`;
        }
        
        if (result.notificationResult) {
          successMessage += `\n\n📢 התראות נשלחו ל-${result.notificationResult.sent} מכשירים`;
          if (result.notificationResult.users) {
            successMessage += ` (${result.notificationResult.users} משתמשים)`;
          }
          if (result.notificationResult.failed > 0) {
            successMessage += `\n⚠️ ${result.notificationResult.failed} מכשירים נכשלו`;
          }
        } else {
          successMessage += '\n\n⚠️ לא נשלחו התראות (אין משתמשים מנויים)';
        }
      }

      toast.success(successMessage);
      
      await loadData();
      
      const updatedWeek = weeks.find(w => w._id === selectedWeek._id);
      if (updatedWeek && onWeekSelect) {
        onWeekSelect({ ...updatedWeek, active: true, lockTime });
      }
      
      setShowActivationDialog(false);
      setSendPushNotifications(true);
      setNotificationImage(null);
      setCustomNotificationTitle("");
      setCustomNotificationBody("");
    } catch (error) {
      console.error('Error activating week:', error);
      toast.error('שגיאה בהפעלת השבוע: ' + error.message);
      setShowActivationDialog(false);
    }
  };

  const addMatch = async () => {
    if (!selectedWeek || !selectedWeek._id) {
      toast.warning('יש לבחור שבוע קודם');
      return;
    }

    if (!newMatch.leagueId || !newMatch.team1 || !newMatch.team2 || !newMatch.date || !newMatch.time) {
      toast.warning('יש למלא את כל השדות');
      return;
    }

    if (!newMatch.date.match(/^\d{1,2}\.\d{1,2}$/)) {
      toast.error('פורמט תאריך לא נכון. השתמש בפורמט DD.MM (לדוגמה: 10.08)');
      return;
    }

    if (!newMatch.time.match(/^\d{1,2}:\d{2}$/)) {
      toast.error('פורמט שעה לא נכון. השתמש בפורמט HH:MM (לדוגמה: 20:00)');
      return;
    }

    try {
      const response = await fetch(`${API_URL}/matches`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weekId: selectedWeek._id,
          leagueId: newMatch.leagueId,
          team1: newMatch.team1,
          team2: newMatch.team2,
          date: newMatch.date,
          time: newMatch.time,
          odds: (newMatch.oddsHome || newMatch.oddsDraw || newMatch.oddsAway) ? {
            homeWin: newMatch.oddsHome || undefined,
            draw: newMatch.oddsDraw || undefined,
            awayWin: newMatch.oddsAway || undefined
          } : undefined,
          adminId: user?.id
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `שגיאה בהוספת משחק: ${response.status}`);
      }

      setNewMatch({ 
        leagueId: leagues.length > 0 ? leagues[0]._id : '', 
        team1: '', 
        team2: '', 
        date: '', 
        time: '',
        oddsHome: '',
        oddsDraw: '',
        oddsAway: ''
      });
      await loadWeekData(selectedWeek._id);
      toast.success('משחק נוסף בהצלחה!');
    } catch (error) {
      console.error('שגיאה בהוספת משחק:', error);
      toast.error('שגיאה בהוספת המשחק: ' + error.message);
    }
  };

  const updateMatchResult = async (matchId, team1Goals, team2Goals) => {
    if (!matchId) return;
    if (!isGoals(team1Goals) || !isGoals(team2Goals)) {
      toast.warning('יש למלא את התוצאה של שתי הקבוצות');
      return;
    }
    
    try {
      console.log('🎯 מעדכן תוצאת משחק:', { matchId, team1Goals, team2Goals });
      
      const matchResponse = await fetch(`${API_URL}/matches/${matchId}/result`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          team1Goals: Number(team1Goals),
          team2Goals: Number(team2Goals),
          adminId: user?.id
        })
      });

      if (!matchResponse.ok) {
        throw new Error(`שגיאה בעדכון משחק: ${matchResponse.status}`);
      }

      const updatedMatch = await matchResponse.json();
      console.log('✅ תוצאת משחק עודכנה:', updatedMatch);

      console.log('🧮 מחשב ניקוד מחדש לכל השחקנים...');
      
      const scoresResponse = await fetch(`${API_URL}/scores/calculate/${selectedWeek._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId, adminId: user?.id })
      });

      if (scoresResponse.ok) {
        console.log('✅ ניקוד חושב מחדש בהצלחה');
        toast.success('תוצאה נשמרה והניקוד חושב מחדש!');
      } else {
        console.log('⚠️ התוצאה נשמרה אבל הייתה בעיה בחישוב הניקוד');
        toast.warning('התוצאה נשמרה אבל הייתה בעיה בחישוב הניקוד');
      }

      await loadWeekData(selectedWeek._id);
      
    } catch (error) {
      console.error('Error updating result:', error);
      toast.error('שגיאה בעדכון התוצאה');
    }
  };

  const handleEditMatch = async (matchId) => {
    if (!editingMatchDetails || !editingMatchDetails._id) return;
    
    try {
      const response = await fetch(`${API_URL}/matches/${matchId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leagueId: editingMatchDetails.leagueId,
          team1: editingMatchDetails.team1,
          team2: editingMatchDetails.team2,
          date: editingMatchDetails.date,
          time: editingMatchDetails.time,
          odds: (editingMatchDetails.oddsHome || editingMatchDetails.oddsDraw || editingMatchDetails.oddsAway) ? {
            homeWin: editingMatchDetails.oddsHome || undefined,
            draw: editingMatchDetails.oddsDraw || undefined,
            awayWin: editingMatchDetails.oddsAway || undefined
          } : null,
          adminId: user?.id
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'שגיאה בעדכון המשחק');
      }

      toast.success('✅ המשחק עודכן בהצלחה!');
      setEditingMatchDetails(null);
      await loadWeekData(selectedWeek._id);
    } catch (error) {
      console.error('שגיאה בעדכון משחק:', error);
      toast.error('שגיאה בעדכון המשחק: ' + error.message);
    }
  };

  const handleDeleteMatch = async (matchId, matchName) => {
    if (window.confirm(`האם אתה בטוח שברצונך למחוק את המשחק:\n${matchName}?`)) {
      try {
        const response = await fetch(`${API_URL}/matches/${matchId}?adminId=${user?.id}`, {
          method: 'DELETE'
        });

        if (!response.ok) {
          throw new Error('שגיאה במחיקת המשחק');
        }

        toast.success('✅ המשחק נמחק בהצלחה!');
        await loadWeekData(selectedWeek._id);
      } catch (error) {
        console.error('שגיאה במחיקת משחק:', error);
        toast.error('שגיאה במחיקת המשחק');
      }
    }
  };

  const deleteMatchResult = async (matchId) => {
    if (!window.confirm('האם אתה בטוח שברצונך למחוק את תוצאת המשחק?')) {
      return;
    }
    
    try {
      console.log('🗑️ מוחק תוצאת משחק:', matchId);
      
      const response = await fetch(`${API_URL}/matches/${matchId}/result?adminId=${user?.id}`, {
        method: 'DELETE'
      });

      if (!response.ok) {
        throw new Error(`שגיאה במחיקת תוצאה: ${response.status}`);
      }

      toast.success('✅ התוצאה נמחקה בהצלחה!');
      
      setEditingMatch(prev => {
        const newState = { ...prev };
        delete newState[matchId];
        return newState;
      });
      
      await loadWeekData(selectedWeek._id);
      
    } catch (error) {
      console.error('שגיאה במחיקת תוצאה:', error);
      toast.error('שגיאה במחיקת התוצאה');
    }
  };

  const formatDateInput = (value) => {
    let cleaned = value.replace(/[^\d.]/g, '');
    
    const dotCount = (cleaned.match(/\./g) || []).length;
    if (dotCount > 1) {
      const firstDotIndex = cleaned.indexOf('.');
      cleaned = cleaned.substring(0, firstDotIndex + 1) + 
                cleaned.substring(firstDotIndex + 1).replace(/\./g, '');
    }
    
    if (cleaned.length === 2 && !cleaned.includes('.')) {
      cleaned = cleaned + '.';
    }
    
    if (cleaned.length > 5) {
      cleaned = cleaned.substring(0, 5);
    }
    
    return cleaned;
  };

  const formatTimeInput = (value) => {
    let cleaned = value.replace(/[^\d:]/g, "");
    const colonCount = (cleaned.match(/:/g) || []).length;
    if (colonCount > 1) {
      const firstColonIndex = cleaned.indexOf(":");
      cleaned = cleaned.substring(0, firstColonIndex + 1) + 
                cleaned.substring(firstColonIndex + 1).replace(/:/g, "");
    }
    if (!cleaned.includes(":") && cleaned.length >= 2) {
      cleaned = cleaned.substring(0, 2) + ":" + cleaned.substring(2);
    }
    if (cleaned.length > 5) {
      cleaned = cleaned.substring(0, 5);
    }
    return cleaned;
  };

  const months = [
    { value: 1, label: 'ינואר' },
    { value: 2, label: 'פברואר' },
    { value: 3, label: 'מרץ' },
    { value: 4, label: 'אפריל' },
    { value: 5, label: 'מאי' },
    { value: 6, label: 'יוני' },
    { value: 7, label: 'יולי' },
    { value: 8, label: 'אוגוסט' },
    { value: 9, label: 'ספטמבר' },
    { value: 10, label: 'אוקטובר' },
    { value: 11, label: 'נובמבר' },
    { value: 12, label: 'דצמבר' }
  ];

  const seasons = ['2025-26', '2026-27', '2027-28'];

  const organizeWeeksBySeasonAndMonth = () => {
    const organized = {};
    
    weeks.forEach(week => {
      const season = week.season || '2025-26';
      const month = week.month;
      
      if (!organized[season]) {
        organized[season] = {};
      }
      
      if (!organized[season][month]) {
        organized[season][month] = [];
      }
      
      organized[season][month].push(week);
    });
    
    return organized;
  };

  const organizedWeeks = organizeWeeksBySeasonAndMonth();

  const getSelectedWeekDisplay = () => {
    if (!selectedWeek) return 'בחר שבוע';
    
    const monthLabel = months.find(m => m.value === selectedWeek.month)?.label || '';
    const seasonText = selectedWeek.season && selectedWeek.season !== '2026-27' ? ` (${selectedWeek.season})` : '';
    
    return `${selectedWeek.name} - ${monthLabel}${seasonText}`;
  };

  return (
    <div>
      <h2>ניהול שבועות</h2>

      {/* יצירת שבוע חדש */}
      <div className="card" id="create-week-section" style={{ scrollMarginTop: '1rem' }}>
        <div onClick={() => setCreateWeekOpen(prev => !prev)} style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          cursor: 'pointer', userSelect: 'none', minHeight: '44px'
        }}>
          <h3 style={{ margin: 0 }}>צור שבוע חדש</h3>
          <span style={{ fontSize: 'var(--fs-lg)', transition: 'transform 0.2s ease',
            transform: createWeekOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
        </div>
        {!createWeekOpen ? null : (<div style={{ marginTop: '0.6rem' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 200px' }}>
            <label>שם השבוע:</label>
            <input
              type="text"
              placeholder="לדוגמה: שבוע 1"
              value={newWeek.name}
              onChange={(e) => setNewWeek({ ...newWeek, name: e.target.value })}
              className="input"
            />
          </div>
          
          <div style={{ flex: '1 1 150px' }}>
            <label>חודש:</label>
            <select
              value={newWeek.month}
              onChange={(e) => setNewWeek({ ...newWeek, month: e.target.value })}
              className="input"
            >
              <option value="">בחר חודש</option>
              {months.map(month => (
                <option key={month.value} value={month.value}>
                  {month.label}
                </option>
              ))}
            </select>
          </div>
          
          <div style={{ flex: '1 1 150px' }}>
            <label>עונה:</label>
            <select
              value={newWeek.season}
              onChange={(e) => setNewWeek({ ...newWeek, season: e.target.value })}
              className="input"
            >
              {seasons.map(season => (
                <option key={season} value={season}>
                  {season}
                </option>
              ))}
            </select>
          </div>
          
          <button onClick={createWeek} className="btn btn-primary">
            ➕ צור שבוע
          </button>
        </div>
        </div>)}
      </div>

      {/* בחירת שבוע - Dropdown מקונן */}
      <div className="card" id="week-actions" style={{ position: 'relative', zIndex: 100, scrollMarginTop: '1rem' }}>
        <h3>בחר שבוע לניהול</h3>
        
        <WeekPicker
          organizedWeeks={organizedWeeks}
          months={months}
          selectedWeek={selectedWeek}
          onSelect={handleSelectWeek}
          label={getSelectedWeekDisplay()}
        />

        {selectedWeek && (
          <div style={{ 
            padding: '1rem', 
            backgroundColor: 'var(--surface-2, #f8f9fa)', 
            borderRadius: '6px',
            marginTop: '1rem'
          }}>
            <div style={{ 
              display: 'flex', 
              gap: '0.5rem', 
              flexWrap: 'wrap',
              alignItems: 'center'
            }}>
              <strong style={{ marginLeft: '0.5rem' }}>
                נבחר: {selectedWeek.name}
              </strong>
              
              {!selectedWeek.active && !selectedWeek.locked && (
                <button onClick={activateWeek} className="btn btn-success">
                  ▶️ הפעל שבוע
                </button>
              )}
              {selectedWeek.active && !selectedWeek.locked && (
                <span style={{ padding: '0.5rem', color: 'var(--good-fg, #28a745)', fontWeight: 'bold' }}>
                  🟢 השבוע פעיל
                </span>
              )}
              {selectedWeek.locked && (
                <span style={{ padding: '0.5rem', color: 'var(--bad-fg, #dc3545)', fontWeight: 'bold' }}>
                  🔒 השבוע נעול
                </span>
              )}
              {selectedWeek.active && (
                <button onClick={deactivateWeek} className="btn" style={{ backgroundColor: '#ffc107', color: '#000' }}>
                  ⏸️ כבה שבוע
                </button>
              )}
              <div ref={weekMenuRef} style={{ position: 'relative', marginInlineStart: 'auto' }}>
                <button
                  type="button"
                  onClick={() => setWeekMenuOpen((o) => !o)}
                  className="btn"
                  aria-haspopup="menu"
                  aria-expanded={weekMenuOpen}
                  style={{ minHeight: '44px', background: 'var(--surface, #fff)', color: 'var(--text, #222)', border: '1px solid var(--border-2, #ccc)' }}
                >
                  ⋯ עוד
                </button>
                {weekMenuOpen && (
                  <div role="menu" style={{
                    position: 'absolute', top: 'calc(100% + 4px)', insetInlineEnd: 0, zIndex: 50, minWidth: '170px',
                    background: 'var(--surface, #fff)', border: '1px solid var(--border, #e5e7eb)', borderRadius: '10px',
                    boxShadow: '0 8px 24px rgba(0,0,0,.16)', padding: '4px', display: 'flex', flexDirection: 'column'
                  }}>
                    <button
                      type="button" role="menuitem" className="week-menu-item"
                      onClick={() => { setWeekMenuOpen(false); setEditingWeek(editingWeek === selectedWeek._id ? null : selectedWeek._id); }}
                    >
                      ✏️ ערוך שם וחודש
                    </button>
                    <div style={{ height: '1px', background: 'var(--border, #e5e7eb)', margin: '4px 0' }} />
                    <button
                      type="button" role="menuitem" className="week-menu-item"
                      onClick={() => { setWeekMenuOpen(false); deleteWeek(); }}
                      style={{ color: 'var(--bad-fg, #b91c1c)' }}
                    >
                      🗑️ מחק שבוע…
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {editingWeek === selectedWeek?._id && (
          <div style={{ marginTop: '1rem', padding: '1rem', backgroundColor: 'var(--surface-2, #e9ecef)', borderRadius: '4px' }}>
            <h4>עריכת שבוע</h4>
            <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <label>שם:</label>
                <input
                  type="text"
                  id="edit-week-name"
                  defaultValue={selectedWeek.name}
                  className="input"
                />
              </div>
              <div>
                <label>חודש:</label>
                <select
                  id="edit-week-month"
                  defaultValue={selectedWeek.month}
                  className="input"
                >
                  {months.map(month => (
                    <option key={month.value} value={month.value}>
                      {month.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label>עונה:</label>
                <select
                  id="edit-week-season"
                  defaultValue={selectedWeek.season || '2025-26'}
                  className="input"
                >
                  {seasons.map(season => (
                    <option key={season} value={season}>
                      {season}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                onClick={() => {
                  const nameInput = document.getElementById('edit-week-name');
                  const monthSelect = document.getElementById('edit-week-month');
                  const seasonSelect = document.getElementById('edit-week-season');
                  handleEditWeek(
                    selectedWeek._id, 
                    nameInput.value, 
                    monthSelect.value,
                    seasonSelect.value
                  );
                }}
                className="btn btn-success"
              >
                שמור
              </button>
              <button
                onClick={() => setEditingWeek(null)}
                className="btn"
                style={{ backgroundColor: '#6c757d', color: 'white' }}
              >
                ביטול
              </button>
            </div>
          </div>
        )}
      </div>

      {/* פס השלבים של השבוע הנבחר */}
      {selectedWeek && (
        <WeekStepper
          status={weekStatus?.weekId === selectedWeek._id ? weekStatus : null}
          onStep={goStep}
          onAction={onStepAction}
          busyKey={stepBusy}
        />
      )}

      {/* הוסף משחק */}
      {selectedWeek && (
        <div className="card" id="add-match-section" style={{ scrollMarginTop: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <div onClick={() => setAddMatchOpen(prev => !prev)} style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem',
              cursor: 'pointer', userSelect: 'none', flex: 1, minHeight: '44px'
            }}>
              <h3 style={{ margin: 0 }}>הוסף משחק ל-{selectedWeek.name}</h3>
              <span style={{ fontSize: 'var(--fs-lg)', transition: 'transform 0.2s ease',
                transform: addMatchOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
            </div>
            <button
              onClick={(e) => { e.stopPropagation(); setShowImportModal(true); }}
              className="btn"
              style={{ fontSize: 'var(--fs-sm)' }}
              title="ייבוא משחקים קרובים מ-API-Football"
            >
              📥 הוסף ממאגר
            </button>
          </div>
          {!addMatchOpen ? null : (<div style={{ marginTop: '0.6rem' }}>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div style={{ flex: '1 1 150px' }}>
              <label>ליגה:</label>
              <GroupedPicker
                groups={leagueGroups}
                value={newMatch.leagueId}
                onChange={(id) => setNewMatch({ ...newMatch, leagueId: id })}
                disabled={loadingLeagues}
                placeholder={loadingLeagues ? 'טוען ליגות...' : 'בחר ליגה'}
              />
            </div>
            <div style={{ flex: '1 1 150px' }}>
              <label>קבוצת בית:</label>
              <input
                type="text"
                placeholder="לדוגמה: מכבי חיפה"
                value={newMatch.team1}
                onChange={(e) => setNewMatch({ ...newMatch, team1: e.target.value })}
                className="input"
              />
            </div>
            <div style={{ flex: '1 1 150px' }}>
              <label>קבוצת חוץ:</label>
              <input
                type="text"
                placeholder="לדוגמה: הפועל ת״א"
                value={newMatch.team2}
                onChange={(e) => setNewMatch({ ...newMatch, team2: e.target.value })}
                className="input"
              />
            </div>
            <div style={{ flex: '1 1 100px' }}>
              <label>תאריך (DD.MM):</label>
              <input
                type="text"
                placeholder="10.08"
                value={newMatch.date}
                onChange={(e) => setNewMatch({ ...newMatch, date: formatDateInput(e.target.value) })}
                className="input"
              />
            </div>
            <div style={{ flex: '1 1 100px' }}>
              <label>שעה (HH:MM):</label>
              <input
                type="text"
                placeholder="20:00"
                value={newMatch.time}
                onChange={(e) => setNewMatch({ ...newMatch, time: formatTimeInput(e.target.value) })}
                className="input"
              />
            </div>
            <button onClick={addMatch} className="btn btn-primary">
              ➕ הוסף משחק
            </button>
          </div>
          {/* 🆕 יחסים (אופציונלי) */}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #666)', fontWeight: 'bold' }}>📊 יחסים (אופציונלי):</span>
            <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
              <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>1:</label>
              <input
                type="number"
                step="0.1"
                min="1"
                placeholder="בית"
                value={newMatch.oddsHome}
                onChange={(e) => setNewMatch({ ...newMatch, oddsHome: e.target.value })}
                className="input"
                style={{ width: '70px', textAlign: 'center' }}
              />
              <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>X:</label>
              <input
                type="number"
                step="0.1"
                min="1"
                placeholder="תיקו"
                value={newMatch.oddsDraw}
                onChange={(e) => setNewMatch({ ...newMatch, oddsDraw: e.target.value })}
                className="input"
                style={{ width: '70px', textAlign: 'center' }}
              />
              <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>2:</label>
              <input
                type="number"
                step="0.1"
                min="1"
                placeholder="חוץ"
                value={newMatch.oddsAway}
                onChange={(e) => setNewMatch({ ...newMatch, oddsAway: e.target.value })}
                className="input"
                style={{ width: '70px', textAlign: 'center' }}
              />
            </div>
          </div>
          </div>)}
        </div>
      )}

      {/* רשימת משחקים */}
      {selectedWeek && matches.length > 0 && (
        <div className="card" id="matches-section" style={{ scrollMarginTop: '1rem' }}>
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem'
          }}>
            <div onClick={() => setMatchListOpen(prev => !prev)} style={{
              display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer', userSelect: 'none', flex: 1, minHeight: '44px'
            }}>
              <h2 style={{ margin: 0 }}>משחקי {selectedWeek.name}</h2>
              <span style={{ fontSize: 'var(--fs-lg)', transition: 'transform 0.2s ease',
                transform: matchListOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
            </div>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                if (syncingResults) return;
                setSyncingResults(true);
                console.log('🔄 [SYNC] starting for week', selectedWeek._id, selectedWeek.name);
                try {
                  const syncRes = await fetch(`${API_URL}/external/sync-results/${selectedWeek._id}`, { method: 'POST' });
                  const r = await syncRes.json().catch(() => ({}));
                  console.log('🔄 [SYNC] response:', r);
                  if (!syncRes.ok) throw new Error(r.message || `HTTP ${syncRes.status}`);
                  let msg = `✅ נבדקו ${r.checked || 0} משחקים, עודכנו ${r.updated || 0}`;
                  if (r.skippedManual) msg += `\n⏭️ דולגו ${r.skippedManual} עם תוצאה ידנית`;
                  if (r.skippedFuture) msg += `\n⏰ דולגו ${r.skippedFuture} שעוד לא התחילו`;
                  if (r.skippedNoExternal) msg += `\n❓ דולגו ${r.skippedNoExternal} בלי מזהה חיצוני`;
                  if (r.alreadyUpToDate) msg += `\n✔️ ${r.alreadyUpToDate} כבר מעודכנים`;
                  if (r.flipped?.length) msg += `\n🔁 ${r.flipped.length} בסדר הפוך מ-365 - התוצאה הוכנסה בסדר שלנו`;
                  if (r.notFinished) msg += `\n⏳ ${r.notFinished} עדיין לא הסתיימו`;
                  if (r.errors?.length) {
                    msg += `\n⚠️ ${r.errors.length} שגיאות`;
                    console.warn('🔄 [SYNC] errors:', r.errors);
                  }
                  if (r.updated > 0) {
                    msg += '\n\n🔄 מריץ חישוב נקודות...';
                    toast.info(msg);
                    console.log('🔄 [SYNC] calculating scores...');
                    const calcRes = await fetch(`${API_URL}/scores/calculate/${selectedWeek._id}`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      // המשחקים שהתוצאה שלהם נכנסה עכשיו - בלעדיהם לא נשלחת התראת "בול"
                      body: JSON.stringify({ matchIds: r.updatedMatchIds || [] })
                    });
                    const calcJson = await calcRes.json().catch(() => ({}));
                    console.log('🔄 [SYNC] score calc response:', calcJson);
                    if (!calcRes.ok) throw new Error(calcJson.message || 'חישוב נקודות נכשל');
                    toast.success('✅ נקודות חושבו בהצלחה');
                  } else {
                    toast.info(msg);
                  }
                  await loadWeekData(selectedWeek._id);
                } catch (err) {
                  console.error('❌ [SYNC] error:', err);
                  toast.error('❌ שגיאה בסנכרון תוצאות: ' + err.message);
                } finally {
                  setSyncingResults(false);
                }
              }}
              className="btn"
              disabled={syncingResults}
              style={{ fontSize: 'var(--fs-sm)' }}
              title="מושך תוצאות אוטומטית מהמאגר ומריץ חישוב נקודות"
            >
              {syncingResults ? '⏳ מסנכרן...' : '🔄 עדכן תוצאות מהמאגר'}
            </button>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                if (syncingOdds) return;
                setSyncingOdds(true);
                try {
                  const res = await fetch(`${API_URL}/external/sync-odds/${selectedWeek._id}`, { method: 'POST' });
                  const r = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(r.message || `HTTP ${res.status}`);
                  let msg = `✅ נבדקו ${r.checked || 0} משחקים, עודכנו ${r.updated || 0}`;
                  if (r.unchanged) msg += `\n➖ ${r.unchanged} ללא שינוי`;
                  if (r.noOdds) msg += `\n⏳ ${r.noOdds} עדיין בלי יחסים בווינר`;
                  if (r.noExternal) msg += `\n❓ ${r.noExternal} בלי התאמה ב-365scores`;
                  if (r.noOdds) msg += '\n\nווינר מפרסמים יחסים רק למחזור הקרוב — נסה שוב קרוב יותר למשחקים.';
                  toast.info(msg);
                  await loadWeekData(selectedWeek._id);
                } catch (err) {
                  console.error('❌ [SYNC-ODDS] error:', err);
                  toast.error('❌ שגיאה בעדכון היחסים: ' + err.message);
                } finally {
                  setSyncingOdds(false);
                }
              }}
              className="btn"
              disabled={syncingOdds}
              style={{ fontSize: 'var(--fs-sm)' }}
              title="מושך את יחסי ווינר העדכניים מ-365scores. ווינר מפרסמים יחסים רק למחזור הקרוב"
            >
              {syncingOdds ? '⏳ מושך...' : '💰 עדכן יחסי ווינר'}
            </button>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                if (syncingTv) return;
                setSyncingTv(true);
                try {
                  const res = await fetch(`${API_URL}/external/sync-tv/${selectedWeek._id}`, { method: 'POST' });
                  const r = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(r.message || `HTTP ${res.status}`);
                  let msg = `📺 נבדקו ${r.checked || 0} משחקים · ${r.withTv || 0} עם ערוץ`;
                  if (r.updated) msg += ` · ${r.updated} עודכנו`;
                  if (r.failed) msg += `\n⚠️ ${r.failed} נכשלו`;
                  toast.info(msg);
                  await loadWeekData(selectedWeek._id);
                } catch (err) {
                  toast.error('❌ שגיאה בעדכון הערוצים: ' + err.message);
                } finally {
                  setSyncingTv(false);
                }
              }}
              className="btn"
              disabled={syncingTv}
              style={{ fontSize: 'var(--fs-sm)' }}
              title="מושך מ-365 באיזה ערוץ ישראלי כל משחק משודר. מתעדכן גם מעצמו כל שלוש שעות"
            >
              {syncingTv ? '⏳ בודק...' : '📺 עדכן ערוצים'}
            </button>
          </div>
          {!matchListOpen ? null : (<div style={{ marginTop: '0.6rem' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {matches.map(match => {
              const isEditingThis = editingMatchDetails?._id === match._id;
              const currentResult = editingMatch[match._id] || { team1Goals: '', team2Goals: '' };
              const canSave = isGoals(currentResult.team1Goals) && isGoals(currentResult.team2Goals);
              const hasResult = match.result?.team1Goals !== undefined && match.result?.team2Goals !== undefined;
              
              return (
                <div
                  key={match._id}
                  style={{
                    padding: '1rem',
                    border: '1px solid var(--border-2, #ddd)',
                    borderRadius: '8px',
                    backgroundColor: isEditingThis ? '#f0f8ff' : 'var(--surface-2, #f8f9fa)'
                  }}
                >
                  {/* שורה 1: פרטי המשחק בלבד. הכפתורים עברו לשורת פעולות נפרדת */}
                  <div style={{ marginBottom: '0.6rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem 0.5rem', flexWrap: 'wrap' }}>
                      <LeagueLogo league={match.leagueId} size={16} />
                      <span
                        style={{
                          padding: '2px 8px',
                          backgroundColor: match.leagueId?.color || match.color || '#6c757d',
                          color: textOn(match.leagueId?.color || match.color || '#6c757d'),
                          borderRadius: '4px',
                          fontSize: 'var(--fs-xs)',
                          fontWeight: 'bold'
                        }}
                      >
                        {match.leagueId?.name || match.league || 'לא מוגדר'}
                      </span>
                      <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #666)', whiteSpace: 'nowrap' }}>
                        📅 {match.date} ⏰ {match.time}
                      </span>
                      {match.round && (
                        <span style={{
                          padding: '1px 6px', borderRadius: '10px', fontSize: 'var(--fs-xs)',
                          background: 'var(--surface-3, #f0f2f5)', color: 'var(--text-3, #888)'
                        }}>
                          {match.round}
                        </span>
                      )}
                      {/* משחק דחוי לא ייתן תוצאה לעולם, והשבוע לא ייסגר
                          בלי שמישהו יטפל בו */}
                      {match.postponed && (
                        <span
                          title="הספק מדווח שהמשחק נדחה או ננטש"
                          style={{
                            padding: '1px 7px', borderRadius: '10px', fontSize: 'var(--fs-xs)', fontWeight: 700,
                            background: 'var(--warn-bg, #fff3cd)', color: 'var(--warn-fg, #9a7b3f)'
                          }}
                        >
                          🚫 {match.postponedText || 'נדחה'}
                        </span>
                      )}
                      {match.odds && (match.odds.homeWin || match.odds.draw || match.odds.awayWin) && (
                        <span style={{ 
                          fontSize: 'var(--fs-xs)', 
                          color: '#5c3300',
                          backgroundColor: '#ffd08a',
                          padding: '2px 6px',
                          borderRadius: '4px',
                          fontWeight: 'bold',
                          whiteSpace: 'nowrap'
                        }}>
                          📊 {match.odds.homeWin || '-'} · {match.odds.draw || '-'} · {match.odds.awayWin || '-'}
                        </span>
                      )}
                      <TvChannels match={match} />
                    </div>
                  </div>

                  {isEditingThis ? (
                    <div style={{ 
                      padding: '1rem', 
                      backgroundColor: 'var(--surface, #fff)', 
                      borderRadius: '4px',
                      border: '2px solid #0e7490'
                    }}>
                      <h4 style={{ marginBottom: '1rem', color: 'var(--info-fg, #0e7490)' }}>
                        ✏️ עריכת פרטי משחק
                      </h4>
                      
                      <div style={{ 
                        display: 'grid', 
                        gridTemplateColumns: '1fr 1fr',
                        gap: '1rem',
                        marginBottom: '1rem'
                      }}>
                        <div>
                          <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>ליגה:</label>
                          <GroupedPicker
                            groups={leagueGroups}
                            value={editingMatchDetails.leagueId}
                            onChange={(id) => setEditingMatchDetails({
                              ...editingMatchDetails,
                              leagueId: id
                            })}
                            placeholder="בחר ליגה"
                          />
                        </div>
                        
                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                          <div style={{ flex: 1 }}>
                            <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>תאריך:</label>
                            <input
                              type="text"
                              value={editingMatchDetails.date}
                              onChange={(e) => {
                                const formatted = formatDateInput(e.target.value);
                                setEditingMatchDetails({
                                  ...editingMatchDetails,
                                  date: formatted
                                });
                              }}
                              placeholder="DD.MM"
                              className="input"
                              maxLength="5"
                            />
                          </div>
                          <div style={{ flex: 1 }}>
                            <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>שעה:</label>
                            <input
                              type="text"
                              value={editingMatchDetails.time}
                              onChange={(e) => {
                                const formatted = formatTimeInput(e.target.value);
                                setEditingMatchDetails({
                                  ...editingMatchDetails,
                                  time: formatted
                                });
                              }}
                              placeholder="HH:MM"
                              className="input"
                              maxLength="5"
                            />
                          </div>
                        </div>
                        
                        <div>
                          <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>קבוצה ביתית:</label>
                          <input
                            type="text"
                            value={editingMatchDetails.team1}
                            onChange={(e) => setEditingMatchDetails({
                              ...editingMatchDetails,
                              team1: e.target.value
                            })}
                            className="input"
                          />
                        </div>
                        
                        <div>
                          <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>קבוצה אורחת:</label>
                          <input
                            type="text"
                            value={editingMatchDetails.team2}
                            onChange={(e) => setEditingMatchDetails({
                              ...editingMatchDetails,
                              team2: e.target.value
                            })}
                            className="input"
                          />
                        </div>
                      </div>
                      
                      {/* 🆕 יחסים בעריכה */}
                      <div style={{ 
                        display: 'flex', 
                        gap: '0.5rem', 
                        alignItems: 'center', 
                        marginBottom: '1rem',
                        padding: '0.5rem',
                        backgroundColor: 'var(--surface-2, #f8f9fa)',
                        borderRadius: '4px'
                      }}>
                        <span style={{ fontSize: 'var(--fs-sm)', color: 'var(--text-3, #666)', fontWeight: 'bold', whiteSpace: 'nowrap' }}>📊 יחסים:</span>
                        <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>1:</label>
                        <input
                          type="number"
                          step="0.1"
                          min="1"
                          placeholder="בית"
                          value={editingMatchDetails.oddsHome}
                          onChange={(e) => setEditingMatchDetails({
                            ...editingMatchDetails,
                            oddsHome: e.target.value
                          })}
                          className="input"
                          style={{ width: '70px', textAlign: 'center' }}
                        />
                        <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>X:</label>
                        <input
                          type="number"
                          step="0.1"
                          min="1"
                          placeholder="תיקו"
                          value={editingMatchDetails.oddsDraw}
                          onChange={(e) => setEditingMatchDetails({
                            ...editingMatchDetails,
                            oddsDraw: e.target.value
                          })}
                          className="input"
                          style={{ width: '70px', textAlign: 'center' }}
                        />
                        <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #888)' }}>2:</label>
                        <input
                          type="number"
                          step="0.1"
                          min="1"
                          placeholder="חוץ"
                          value={editingMatchDetails.oddsAway}
                          onChange={(e) => setEditingMatchDetails({
                            ...editingMatchDetails,
                            oddsAway: e.target.value
                          })}
                          className="input"
                          style={{ width: '70px', textAlign: 'center' }}
                        />
                      </div>

                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          onClick={() => handleEditMatch(match._id)}
                          className="btn btn-success"
                          style={{ fontSize: 'var(--fs-sm)' }}
                        >
                          💾 שמור שינויים
                        </button>
                        <button
                          onClick={() => setEditingMatchDetails(null)}
                          className="btn"
                          style={{ backgroundColor: '#6c757d', color: 'white' }}
                        >
                          ביטול
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* שורה 2: קבוצות ותוצאה. בית מימין, חוץ משמאל */}
                      <div style={{
                        display: 'grid',
                        gridTemplateColumns: 'minmax(0, 1fr) 56px 14px 56px minmax(0, 1fr)',
                        gap: '0.4rem',
                        alignItems: 'center',
                        marginBottom: '0.75rem'
                      }}>
                        <div style={{ textAlign: 'center', fontWeight: 600, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', minWidth: 0 }}>
                          {shirtsForMatch(match).team1 ? (
                            <TeamShirt {...shirtsForMatch(match).team1} size={42} shine state={resultState(match, 1)}><TeamLogo name={match.team1} src={match.team1LogoUrl} size={9} /></TeamShirt>
                          ) : (
                            <TeamLogo name={match.team1} src={match.team1LogoUrl} />
                          )}
                          <span style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{match.team1}</span>
                          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', fontWeight: 400 }}>בית</span>
                        </div>
                        {[['team1Goals', match.team1], ['team2Goals', match.team2]].map(([field, team], i) => (
                          <React.Fragment key={field}>
                            {i === 1 && <div aria-hidden="true" style={{ textAlign: 'center', fontSize: 'var(--fs-lg)', fontWeight: 'bold' }}>-</div>}
                            <input
                              {...scoreFieldProps((v) => {
                                setEditingMatch(prev => ({
                                  ...prev,
                                  [match._id]: { ...(prev[match._id] || { team1Goals: '', team2Goals: '' }), [field]: v }
                                }));
                              })}
                              aria-label={`שערים של ${team}`}
                              value={currentResult[field]}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && canSave) updateMatchResult(match._id, currentResult.team1Goals, currentResult.team2Goals);
                              }}
                              // אותה קובייה כמו בכרטיס ההימור של השחקן
                              className="score-tile"
                              data-filled={currentResult[field] !== '' && currentResult[field] != null ? '1' : '0'}
                              placeholder="–"
                              disabled={hasResult}
                            />
                          </React.Fragment>
                        ))}
                        <div style={{ textAlign: 'center', fontWeight: 600, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px', minWidth: 0 }}>
                          {shirtsForMatch(match).team2 ? (
                            <TeamShirt {...shirtsForMatch(match).team2} size={42} shine state={resultState(match, 2)}><TeamLogo name={match.team2} src={match.team2LogoUrl} size={9} /></TeamShirt>
                          ) : (
                            <TeamLogo name={match.team2} src={match.team2LogoUrl} />
                          )}
                          <span style={{ fontSize: 'var(--fs-sm)', lineHeight: 1.25, overflowWrap: 'anywhere' }}>{match.team2}</span>
                          <span style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', fontWeight: 400 }}>חוץ</span>
                        </div>
                      </div>

                      {/* שורה 3: פעולות. שמירה/מצב התוצאה בהתחלה, עריכה ומחיקה בסוף */}
                      <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {!hasResult ? (
                          <button
                            type="button"
                            onClick={() => updateMatchResult(match._id, currentResult.team1Goals, currentResult.team2Goals)}
                            className="btn btn-success"
                            style={{
                              fontSize: 'var(--fs-sm)', minHeight: '44px',
                              // כבוי נראה כבוי: אפור, לא ירוק דהוי שנראה כמו כפתור פעיל
                              ...(canSave ? null : { background: 'var(--surface-3, #e5e7eb)', color: 'var(--text-3, #5f6670)', boxShadow: 'none', opacity: 1 })
                            }}
                            disabled={!canSave}
                            title={canSave ? undefined : 'יש למלא את שתי התוצאות'}
                          >
                            💾 שמור תוצאה
                          </button>
                        ) : (
                          <div style={{
                            padding: '0.45rem 0.75rem',
                            backgroundColor: 'var(--good-bg, #d4edda)',
                            color: 'var(--good-fg, #155724)',
                            borderRadius: '6px',
                            fontWeight: 'bold',
                            fontSize: 'var(--fs-sm)'
                          }}>
                            ✓ סופית <Score home={match.result.team1Goals} away={match.result.team2Goals} />
                            {match.result.finalScore && (
                              <span style={{ marginRight: '0.5rem', fontSize: 'var(--fs-xs)', fontWeight: 'normal', color: 'var(--good-fg, #5a6c5e)' }}>
                                (<Score home={match.result.finalScore.team1Goals} away={match.result.finalScore.team2Goals} />
                                {match.result.finalScore.penalties &&
                                  <>, פנדלים <Score home={match.result.finalScore.penalties.team1} away={match.result.finalScore.penalties.team2} /></>
                                }
                                {' לאחר הארכה'})
                              </span>
                            )}
                          </div>
                        )}

                        <div style={{ display: 'flex', gap: '0.4rem', marginInlineStart: 'auto' }}>
                          {hasResult && (
                            <button
                              type="button"
                              onClick={() => deleteMatchResult(match._id)}
                              className="btn"
                              style={{ fontSize: 'var(--fs-xs)', minHeight: '44px', padding: '4px 10px', backgroundColor: '#ffc107', color: '#000' }}
                              title="מחק תוצאה"
                            >
                              🔄 מחק תוצאה
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setEditingMatchDetails({
                              _id: match._id,
                              leagueId: match.leagueId?._id || '',
                              team1: match.team1,
                              team2: match.team2,
                              date: match.date,
                              time: match.time,
                              oddsHome: match.odds?.homeWin || '',
                              oddsDraw: match.odds?.draw || '',
                              oddsAway: match.odds?.awayWin || ''
                            })}
                            className="btn"
                            style={{ fontSize: 'var(--fs-xs)', minHeight: '44px', padding: '4px 10px', backgroundColor: '#0e7490', color: 'white' }}
                            title="ערוך פרטי משחק"
                          >
                            ✏️ ערוך
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMatch(match._id, `${match.team1} נגד ${match.team2}`)}
                            className="btn btn-danger"
                            style={{ fontSize: 'var(--fs-xs)', minHeight: '44px', minWidth: '44px', padding: '4px 8px' }}
                            title="מחק משחק"
                            aria-label={`מחק את המשחק ${match.team1} נגד ${match.team2}`}
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
          </div>)}
        </div>
      )}

      {/* דיאלוג אישור הפעלת שבוע */}
      {showActivationDialog && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.5)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 100000
        }}>
          <div className="card" style={{
            maxWidth: '500px',
            width: '90%',
            margin: '1rem',
            maxHeight: '85vh',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}>
            <h3 style={{ marginBottom: '1rem', flexShrink: 0 }}>🏆 הפעלת שבוע</h3>

            <div style={{ overflowY: 'auto', flex: 1, paddingLeft: '0.25rem', paddingRight: '0.25rem' }}>
            <p style={{ marginBottom: '1.5rem', lineHeight: '1.6' }}>
              האם להפעיל את השבוע <strong>{selectedWeek?.name}</strong>?
            </p>

            {/* אופן הנעילה */}
            <label style={{
              display: 'flex', alignItems: 'flex-start', gap: '0.5rem', cursor: 'pointer',
              backgroundColor: 'var(--surface-2, #f8f9fa)', padding: '0.8rem 1rem', borderRadius: '8px', marginBottom: '1rem'
            }}>
              <input
                type="checkbox"
                checked={lockPerMatch}
                onChange={(e) => {
                  const on = e.target.checked;
                  setLockPerMatch(on);
                  // הנוסח הדיפולטי של ההתראה מתעדכן יחד עם המתג
                  setCustomNotificationBody((b) => (on ? b.replace(/^🔒 נעילה: /, '🔒 כל משחק נסגר כשהוא מתחיל. הראשון: ') : b.replace(/^🔒 כל משחק נסגר כשהוא מתחיל\. הראשון: /, '🔒 נעילה: ')));
                }}
                style={{ width: '20px', height: '20px', cursor: 'pointer', marginTop: '2px' }}
              />
              <span style={{ flex: 1 }}>
                <strong>⏱️ כל משחק נסגר בנפרד, כשהוא מתחיל</strong>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', marginTop: '0.25rem' }}>
                  {lockPerMatch
                    ? 'אפשר להמר על כל משחק עד שעת הפתיחה שלו. ההימורים של כולם על משחק נחשפים רק כשהוא מתחיל. משחק בלי שעה נסגר עם המשחק הראשון.'
                    : 'כבוי: כל השבוע ננעל יחד בזמן המשחק הראשון (השיטה הישנה).'}
                </div>
              </span>
            </label>

            {/* ✅ אינדיקטור העלאה */}
            {uploadingImage && (
              <div style={{
                padding: '1rem',
                backgroundColor: 'var(--warn-bg, #fff3cd)',
                borderRadius: '6px',
                marginBottom: '1rem',
                textAlign: 'center',
                fontWeight: 'bold',
                color: 'var(--warn-fg, #856404)'
              }}>
                ⏳ מעלה תמונה ל-ImgBB...
              </div>
            )}

            <div style={{
              backgroundColor: 'var(--surface-2, #f8f9fa)',
              padding: '1rem',
              borderRadius: '8px',
              marginBottom: '1.5rem'
            }}>
              <label style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                cursor: 'pointer',
                fontSize: 'var(--fs-md)'
              }}>
                <input
                  type="checkbox"
                  checked={sendPushNotifications}
                  onChange={(e) => setSendPushNotifications(e.target.checked)}
                  style={{
                    width: '20px',
                    height: '20px',
                    cursor: 'pointer'
                  }}
                  disabled={uploadingImage}
                />
                <span style={{ flex: 1 }}>
                  <strong>📢 שלח התראות Push לכל המשתמשים</strong>
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', marginTop: '0.25rem' }}>
                    ההתראה תכלול את שם השבוע ושעת הנעילה
                  </div>
                </span>
              </label>
              
              {/* העלאת תמונה */}
              {sendPushNotifications && (
                <div style={{ marginTop: '1rem' }}>
                  <label style={{ fontSize: 'var(--fs-sm)', fontWeight: '500', marginBottom: '0.5rem', display: 'block' }}>
                    🖼️ תמונה להודעה (אופציונלי)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const file = e.target.files[0];
                      if (file) {
                        if (file.size > 10 * 1024 * 1024) {
                          toast.error('התמונה גדולה מדי! מקסימום 10MB');
                          e.target.value = '';
                          return;
                        }
                        const reader = new FileReader();
                        reader.onloadend = () => setNotificationImage(reader.result);
                        reader.readAsDataURL(file);
                      }
                    }}
                    className="input"
                    style={{ width: '100%', padding: '0.5rem' }}
                    disabled={uploadingImage}
                  />
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', marginTop: '0.25rem' }}>
                    מקסימום 10MB • JPG, PNG, GIF • יועלה אוטומטית ל-ImgBB
                  </div>
                  {notificationImage && (
                    <div style={{ marginTop: '0.5rem' }}>
                      <img 
                        src={notificationImage} 
                        alt="תצוגה מקדימה" 
                        style={{ 
                          width: '100%', 
                          maxHeight: '120px', 
                          objectFit: 'cover', 
                          borderRadius: '4px',
                          border: '2px solid #28a745'
                        }}
                      />
                      <button
                        onClick={() => setNotificationImage(null)}
                        style={{
                          marginTop: '0.5rem',
                          padding: '0.25rem 0.75rem',
                          backgroundColor: '#dc3545',
                          color: 'white',
                          border: 'none',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          fontSize: 'var(--fs-xs)'
                        }}
                        disabled={uploadingImage}
                      >
                        🗑️ הסר תמונה
                      </button>
                    </div>
                  )}
                </div>
              )}
              
              {sendPushNotifications && (
                <div style={{
                  marginTop: '1rem',
                  padding: '0.75rem',
                  backgroundColor: 'var(--surface, #fff)',
                  border: '1px solid var(--border-2, #dee2e6)',
                  borderRadius: '6px'
                }}>
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)', marginBottom: '0.5rem', fontWeight: 'bold' }}>
                    ✏️ עריכת הודעה:
                  </div>
                  <div style={{ marginBottom: '0.5rem' }}>
                    <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>כותרת:</label>
                    <input
                      type="text"
                      value={customNotificationTitle}
                      onChange={(e) => setCustomNotificationTitle(e.target.value)}
                      className="input"
                      style={{ width: '100%', fontSize: 'var(--fs-sm)' }}
                      placeholder="כותרת ההודעה"
                      disabled={uploadingImage}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 'var(--fs-xs)', color: 'var(--text-3, #666)' }}>תוכן:</label>
                    <textarea
                      value={customNotificationBody}
                      onChange={(e) => setCustomNotificationBody(e.target.value)}
                      className="input"
                      style={{ width: '100%', fontSize: 'var(--fs-sm)', minHeight: '60px', resize: 'vertical' }}
                      placeholder="תוכן ההודעה"
                      disabled={uploadingImage}
                    />
                  </div>
                  <div style={{
                    marginTop: '0.5rem',
                    padding: '0.5rem',
                    backgroundColor: 'var(--surface-2, #f8f9fa)',
                    borderRadius: '4px',
                    fontSize: 'var(--fs-xs)',
                    color: 'var(--text-3, #666)'
                  }}>
                    💡 תצוגה מקדימה:{' '}
                    <div style={{ whiteSpace: 'pre-line', color: 'var(--text, #212529)', marginTop: '0.25rem', fontWeight: '500' }}>
                      {customNotificationTitle}{'\n'}{customNotificationBody}
                    </div>
                  </div>
                </div>
              )}
            </div>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexShrink: 0, paddingTop: '1rem', borderTop: '1px solid #dee2e6' }}>
              <button
                onClick={() => {
                  setShowActivationDialog(false);
                  setSendPushNotifications(true);
                  setNotificationImage(null);
                  setCustomNotificationTitle("");
                  setCustomNotificationBody("");
                }}
                className="btn"
                style={{
                  backgroundColor: '#6c757d',
                  color: 'white',
                  padding: '0.5rem 1rem'
                }}
                disabled={uploadingImage}
              >
                ❌ ביטול
              </button>
              <button
                onClick={confirmActivateWeek}
                className="btn btn-success"
                style={{
                  padding: '0.5rem 1.5rem',
                  fontWeight: 'bold'
                }}
                disabled={uploadingImage}
              >
                {uploadingImage ? '⏳ מעלה תמונה...' : '✅ הפעל שבוע'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* מודל ייבוא משחקים מ-API */}
      {showImportModal && selectedWeek && (
        <ImportMatchesModal
          week={selectedWeek}
          previousWeek={weeks[weeks.findIndex((w) => w._id === selectedWeek._id) + 1] || null}
          leagues={leagues}
          adminId={user?._id || user?.id}
          onClose={() => setShowImportModal(false)}
          onImported={() => loadWeekData(selectedWeek._id)}
        />
      )}
    </div>
  );
}

export default WeeksManagement;