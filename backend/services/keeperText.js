// 🧤 מה השוער עשה בשער, מתוך התיאור הכתוב של 365 (באנגלית). כללים בלבד, בלי AI:
// רץ פעם אחת בשרת כשהשער מגיע. כשהמשפט לא חד-משמעי - null, והשידור הוא המחשה.
//
// { act, side? }
//   touch - נגע ולא עצר      rebound - הדף, והריבאונד נכנס   out - עברו אותו, השער היה ריק
//   wrong - זינק לצד השני    still - לא זז                    dive - זינק נכון ולא הגיע
//   over  - הקפיצו מעליו     legs  - בין הרגליים              miss - בלי סיכוי, לא הגיע
//   side: 'L' | 'R' - ימין ושמאל של השוער עצמו, כשכתוב "to his right"
const plain = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'").replace(/\s+/g, ' ');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function readKeeper(comment, keeperNames = []) {
  const text = plain(comment);
  if (!text) return null;
  const names = keeperNames.map(plain).flatMap((n) => [n, n.split(' ').pop()]).filter((n) => n.length > 2).map(esc);
  const G = `(?:${[...names, "(?:the |a |his |opposing |home |away |visiting |helpless |[A-Z][\\w-]+ )*(?:goalkeeper|keeper|goalie|shot-?stopper)"].join('|')})(?:'s)?`;
  const has = (p) => new RegExp(p, 'i').test(text);
  const hand = '(?:hands?|fingers?|fingertips?|palms?|gloves?|touch|foot|leg|arm|something)';

  const missed = has(`(?:can't|cannot|could ?n[o']t|unable to|fails? to|failing to|without|n[o']t) (?:even )?(?:get(?:ting)?|lay(?:ing)?|do) [^.!?]{0,25}${hand}`);
  const saved = has(`${G} (?:can only |could only |initially |brilliantly |superbly )?(?:parr(?:y|ies|ied)|spills?|spilled|saves?|saved|blocks?)\\b(?! the (?:day|game))`)
    || has(`(?:saved|kept out|parried|denied|blocked|pushed|palmed|spilled)(?: \\w+){0,4} by (?:a \\w+ )?${G}`)
    || has(`\\bsave (?:from|by) ${G}`) || has(`${G} (?:makes?|making|made) (?:a |the )?(?:\\w+ )?save`) || has(`(?:he|goalkeeper|keeper) can only parry`)
    || has(`palm (?:it|the ball) (?:straight )?(?:into the path|to)\\b`) || has('squirm\\w* (?:under|underneath) him\\b[^.!?]{0,40}(?:before|allow)');
  // הדיפה ואז שער: השוער עצר את הבעיטה הקודמת
  if (saved && !has(`squirm\\w* (?:between|through)|own net`) && has('rebound|follow|falls?\\b|fell\\b|loose ball|react|pounce|taps?\\b|bundle|(?:fires?|fired) (?:it )?(?:in|home)\\b|slot|squeez|smash|applies|apply|passes into|converts|second chance|gobble|spill')) return { act: 'rebound' };
  if (has('(?:empty|open|unguarded|gaping|vacant) (?:net|goal)\\b') || has(`\\bround(?:s|ed|ing)? ${G}`)) return { act: 'out' };
  if (has(`\\b(?:chip|lob|dink|scoop|lift)(?:s|ed|ped|bed|ping|bing|ing)?\\b[^.!?]{0,40} over (?:the (?:onrushing|advancing|oncoming|stranded) )?${G}`)) return { act: 'over' };
  if (has(`(?:through|between|under) (?:the )?legs of ${G}`) || has(`(?:through|between|under) ${G} legs`)) return { act: 'legs' };
  if (!missed && (has(`${G}[^.!?]{0,35} (?:get|gets|got|getting|gives|has) (?:[\\w-]+ ){0,4}${hand} (?:to|on|on to|onto)\\b`)
    || has(`(?:squirms?|squirmed|slips?|slipped|bursts?|goes|went|creeps?) (?:\\w+ )?(?:through|under|underneath|between|past|beneath|out of) [^.!?]{0,25}(?:hands|gloves|grasp|fingers)`)
    || has(`(?:squirms?|squirmed) (?:through|under|underneath|between|past|beneath) (?:\\w+ )?${G}`)
    || has(`(?:off|via|through) (?:the )?(?:${G} |his )?(?:hands|gloves|fingertips|outstretched hand)`)
    || has(`(?:${G}|\\bhe) (?:can only|could only) (?:help|palm|push|tip|parry|turn|divert) (?:it |the (?:ball|shot|effort|kick) )?(?:\\w+ )?(?:into|onto|in\\b)`))) return { act: 'touch' };
  const dv = '(?:dives?|dived|diving|goes|went|going|guess(?:es|ed|ing)?)';
  if (has(`(?:sends?|sent|sending) ${G} (?:\\w+ )?the wrong way`) || has(`${G}[^.!?]{0,25} ${dv} (?:\\w+ )?(?:the )?(?:other|wrong|opposite) (?:way|direction|side)`) || has(`wrong-?foot(?:s|ed|ing) ${G}`) || has(`${G} (?:was |is )?(?:completely |totally )?wrong-?footed`)) return { act: 'wrong' };
  if (has(`(?:rooted|motionless|flat-?footed|frozen|statuesque) ${G}`) || has(`${G}[^.!?]{0,25} (?:rooted|motionless|flat-?footed|frozen)`) || has(`${G}(?:, who)? (?:does ?n[o']t|did ?n[o']t|barely) (?:even )?move`)) return { act: 'still' };
  const to = new RegExp(`${G}[^.!?]{0,30}${dv}[^.!?]{0,25} to his (left|right)`, 'i').exec(text);
  if (to) return { act: 'dive', side: to[1].toLowerCase() === 'left' ? 'L' : 'R' };
  if (has(`${G}[^.!?]{0,30} ${dv} (?:\\w+ )?(?:the )?(?:right|correct) (?:way|direction)`) || has(`${G}[^.!?]{0,10} guess(?:es|ed)? (?:right|correctly)`)) return { act: 'dive' };
  if (has(`(?:beyond|past|leav(?:es|ing)|left|reach of|evades?|dive of) (?:the |a )?(?:(?:despairing|diving|outstretched|sprawling|full-?stretch) )+(?:dive |hand |arm |foot )?(?:of )?${G}`) || has(`${G}(?: at full[- ]stretch| (?:despairing |desperate |full-?stretch )+dive)`) || has(`(?:evad\\w+|beyond|across|past) (?:the )?(?:\\w+ )?dive of ${G}`)) return { act: 'dive' };
  if (has(`(?:helpless|stranded) ${G}`) || has(`${G} (?:left |is left |was left |absolutely )*(?:helpless|stranded)`) || has(`(?:${G}|leaving (?:him|the keeper)) (?:had |has |have |is left |left |stands? |stood )?(?:with )?(?:absolutely |precious |very )?(?:no|little|zero) (?:little )?chance`)) return { act: 'miss' };
  return null;
}
module.exports = { readKeeper };
