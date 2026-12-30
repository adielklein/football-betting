const test = require('node:test');
const assert = require('node:assert');
const { readKeeper } = require('./keeperText');

const K = ['Lukas Hornicek', 'Djordje Petrovic', 'Alisson', 'Bart Verbruggen'];
const act = (t) => { const r = readKeeper(t, K); return r && r.act + (r.side || ''); };

test('ניסוחים אמיתיים מהתיאורים של 365', () => {
  for (const [want, text] of [
    ['touch', 'Hornicek gets a hand to push the kick on the post, but it nestles in the other side of the net.'],
    ['touch', "It squirms between the Brazilian keeper's hands!"],
    ['touch', 'The goalkeeper gets his right hand to it but can only palm the ball into his own net.'],
    ['rebound', 'The goalkeeper parries right in front of the goal, with Dewsbury-Hall the quickest to react and smash into the empty net.'],
    ['rebound', 'His strike is saved by Petrović, but the rebound falls to Vanaken, who taps home.'],
    ['diveR', 'Petrovic dives the correct way to his right, but is beaten by the accuracy of the kick.'],
    ['dive', 'The striker calmly slots home, with Petrovic diving the right way but unable to get his hand on it.'],
    ['wrong', 'He sends Hornicek the wrong way from 12 yards.'],
    ['wrong', 'He slots his spot-kick to the right of Petrovic, who dives the other way.'],
    ['still', 'He sweeps it past a flat-footed Petrovic.'],
    ['over', 'He bursts into the box before dinking a lovely finish over Alisson.'],
    ['out', 'He is left with the simplest of tap-ins into an empty net.'],
    ['legs', "The ball fizzes through Hornicek's legs."],
    ['miss', 'He finds the top corner, giving Hornicek absolutely no chance.']
  ]) assert.equal(act(text), want, text);
});

test('לא חד-משמעי = לא קובעים כלום', () => {
  for (const t of ['', null, 'Goal! Ajax 2, Utrecht 0. Brandt (Ajax) right footed shot from outside the box to the bottom left corner.', 'GABRIEL SAVES THE GUNNERS! A firm header past Hornicek!', 'He buries it across Verbruggen with a low, left-footed effort.', 'Own Goal by Selvi Clua, Casa Pia.']) assert.equal(readKeeper(t, K), null, String(t));
});
