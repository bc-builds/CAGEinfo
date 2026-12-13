import assert from 'node:assert/strict';
import {estimateBoutStart, estimateBoutWindow, renderBoutTime} from '../assets/js/bout-schedule.js';
const bouts = ['main','main','main','main','main','prelims','prelims','prelims','prelims','early-prelims','early-prelims','early-prelims','early-prelims','early-prelims'].map((section,i)=>({section,red:`Red ${i}`,blue:`Blue ${i}`,time:'04:59'}));
const event={status:'scheduled',date:'2026-12-13T03:00:00Z',bouts};
// Main card: 10 min of introduction, then 40 min per bout.
assert.equal(estimateBoutStart(event,bouts[4]),'2026-12-13T03:10:00.000Z');
assert.equal(estimateBoutStart(event,bouts[0]),'2026-12-13T05:50:00.000Z');
assert.equal(estimateBoutStart(event,bouts[8]),'2026-12-13T01:00:00.000Z');
assert.equal(estimateBoutStart(event,bouts[13]),'2026-12-12T23:00:00.000Z');
assert.ok(Date.parse(estimateBoutStart(event,bouts[9])) < Date.parse(estimateBoutStart(event,bouts[8])));
assert.equal(estimateBoutStart({...event,date:'invalid'},bouts[0]),null);
assert.equal(estimateBoutStart({...event,status:'completed'},bouts[0]),null);
assert.equal(estimateBoutStart({...event,bouts:[{red:'Announced'}]},bouts[0]),null);
assert.equal(estimateBoutStart(event,{...bouts[0]}),null);
assert.equal(renderBoutTime({...event,status:'completed'},bouts[0]),'');
assert.ok(renderBoutTime(event,bouts[0]).includes('Franja estimada'));
assert.ok(!renderBoutTime(event,bouts[0]).includes('04:59'));
assert.ok(renderBoutTime({...event,bouts:[{red:'Announced'}]},bouts[0]).includes('Horario por confirmar'));
console.log('PASS: chronological order, section boundaries, midnight, missing order, past events and elapsed-result isolation');
const fnBouts = Array.from({length:7},()=>({section:'prelims'}));
const fn = {status:'scheduled',date:'2026-11-01T00:00:00+00:00',source:'https://www.ufc.com/event/test',bouts:fnBouts};
fn.sectionSchedule = {eventDate:fn.date,source:fn.source,starts:{main:fn.date,prelims:'2026-10-31T21:00:00+00:00'}};
assert.equal(estimateBoutStart(fn,fnBouts[6]),'2026-10-31T21:00:00.000Z');
assert.equal(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'}).format(new Date(estimateBoutStart(fn,fnBouts[6]))),'22:00');
assert.ok(Date.parse(estimateBoutStart(fn,fnBouts[0])) < Date.parse(fn.date));
assert.equal(estimateBoutStart({...fn,date:'2026-11-02T00:00:00Z'},fnBouts[6]),'2026-11-01T22:00:00.000Z');
assert.equal(estimateBoutStart({...fn,sectionSchedule:{...fn.sectionSchedule,starts:{prelims:'invalid'}}},fnBouts[6]),'2026-10-31T22:00:00.000Z');
console.log('PASS: official three-hour block, Madrid winter time, rescheduling and invalid time fallback');

const fiveBouts=Array.from({length:5},(_,i)=>({section:'main',red:`R${i}`,blue:`B${i}`,scheduledRounds:i===1?5:3}));
const five={status:'scheduled',date:'2026-12-13T03:00:00Z',bouts:fiveBouts};
assert.equal(estimateBoutStart(five,fiveBouts[1]),'2026-12-13T05:10:00.000Z');
assert.equal(estimateBoutStart(five,fiveBouts[0]),'2026-12-13T06:00:00.000Z');
assert.deepEqual(estimateBoutWindow(five,fiveBouts[0]),{start:'2026-12-13T05:40:00.000Z',end:'2026-12-13T06:20:00.000Z',estimate:'2026-12-13T06:00:00.000Z'});
assert.deepEqual(estimateBoutWindow(five,fiveBouts[4]),{start:'2026-12-13T03:10:00.000Z',end:'2026-12-13T03:20:00.000Z',estimate:'2026-12-13T03:10:00.000Z'});
fiveBouts[1].scheduledRounds=undefined;fiveBouts[1].round='5';fiveBouts[1].time='05:00';
assert.equal(estimateBoutStart(five,fiveBouts[0]),'2026-12-13T05:50:00.000Z');
fiveBouts[1]._void=true;
assert.equal(estimateBoutStart(five,fiveBouts[0]),'2026-12-13T05:10:00.000Z');
assert.equal(estimateBoutWindow(five,fiveBouts[1]),null);
const midnight={status:'scheduled',date:'2026-12-13T00:00:00Z',bouts:[{section:'main'},{section:'main'}]};
const range=estimateBoutWindow(midnight,midnight.bouts[0]);
assert.ok(renderBoutTime(midnight,midnight.bouts[0]).includes(`datetime="${range.start}"`));
assert.ok(renderBoutTime(midnight,midnight.bouts[0]).includes(`datetime="${range.end}"`));
const weightedPrelims={...five,bouts:fiveBouts.map(b=>({...b,section:'prelims',scheduledRounds:5,_void:false}))};
assert.ok(Date.parse(estimateBoutStart(weightedPrelims,weightedPrelims.bouts[0])) < Date.parse(weightedPrelims.date));
console.log('PASS: five-round co-main adds 10 minutes, time windows, unknown rounds, cancelled bouts and weighted prelim blocks');

const savedTZ=process.env.TZ;
try {
  process.env.TZ='UTC';
  const crossing={status:'scheduled',date:'2026-12-12T23:00:00Z',bouts:[{section:'main'},{section:'main'}]};
  const markup=renderBoutTime(crossing,crossing.bouts[0]);
  assert.ok(markup.includes('12 dic'));
  assert.ok(markup.includes('13 dic'));
  process.env.TZ='Europe/Madrid';
  const dst={status:'scheduled',date:'2026-10-25T00:00:00Z',bouts:[{section:'main'},{section:'main'}]};
  const dstMarkup=renderBoutTime(dst,dst.bouts[0]);
  assert.ok(dstMarkup.includes('GMT+2'));
  assert.ok(dstMarkup.includes('GMT+1'));
} finally {if(savedTZ===undefined)delete process.env.TZ;else process.env.TZ=savedTZ;}
console.log('PASS: both dates at midnight and explicit offsets across the autumn clock change');

// Live correction (UFC 335, 13 December 2026): late cards move the bouts still to come by the real delay.
{
  const {liveDelay} = await import('../assets/js/bout-schedule.js');
  const card = ['Oliveira','Pereira','Moreno','Green','Pinas'].map(red => ({section:'main', red, blue:`${red} Rival`}))
    .concat(['Phillips','Hooper'].map(red => ({section:'prelims', red, blue:`${red} Rival`})));
  const ufc335 = {status:'scheduled', date:'2026-12-13T02:00:00Z', bouts:card,
    sectionSchedule:{eventDate:'2026-12-13T02:00:00Z', source:'s', starts:{main:'2026-12-13T02:00:00Z', prelims:'2026-12-13T00:00:00Z'}}, source:'s'};
  const at = text => Date.parse(text);
  const start = (event, red, now) => /datetime="([^"]+)"/.exec(renderBoutTime(event, event.bouts.find(b => b.red === red), now))[1];
  // Planned: 10 min of introduction and 40 per main card bout.
  assert.equal(estimateBoutStart(ufc335, card[2]), '2026-12-13T03:30:00.000Z');   // Moreno: he started at 03:33.
  // Before the card nothing moves.
  assert.equal(liveDelay(ufc335, at('2026-12-12T23:00:00Z')), null);
  // Pereira seen in round 2 at 0:16 at 04:22:36: he started at 04:16, 6 min after 04:10; Oliveira moves with him.
  const done = b => ['Pinas','Green','Moreno','Phillips','Hooper'].includes(b.red) ? {...b, winner: b.red, method: 'KO/TKO'} : b;
  const live = {...ufc335, bouts: card.map(done), liveNow: {red: 'Alex Pereira', blue: 'pereira rival', round: '2', time: '0:16'}};
  live.bouts.forEach((b, i) => { b.section = card[i].section; });
  const lateBy = liveDelay(live, at('2026-12-13T04:22:36Z'));
  assert.equal(Math.round(lateBy.delay / 60000), 6);
  assert.equal(start(ufc335, 'Oliveira'), '2026-12-13T04:35:00.000Z');   // Window 04:35–05:05 (he started about 04:55).
  assert.equal(start(live, 'Oliveira', at('2026-12-13T04:22:36Z')), '2026-12-13T04:40:00.000Z');
  // A bout due but not started yet: the next ones cannot start before now.
  const waiting = {...live, liveNow: {red: 'Alex Pereira', blue: 'Pereira Rival', round: '1', time: '0:00'}};
  assert.equal(Math.round(liveDelay(waiting, at('2026-12-13T04:30:00Z')).delay / 60000), 20);
  // Earlier bouts never move, and a card running on time changes nothing.
  assert.equal(start(live, 'Pinas', at('2026-12-13T04:22:36Z')), start(ufc335, 'Pinas'));
  assert.equal(liveDelay({...live, liveNow: {red: 'Alex Pereira', blue: 'Pereira Rival', round: '1', time: '0:30'}}, at('2026-12-13T04:10:30Z')), null);
  // Seven hours after the main card the correction stops.
  assert.equal(liveDelay(waiting, at('2026-12-13T09:30:00Z')), null);
}
console.log('PASS: live correction by the real start of the bout on now');
