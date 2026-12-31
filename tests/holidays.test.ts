import {test} from 'node:test';
import assert from 'node:assert/strict';
import {calendarDatesOn,calendarYear,easterDate,isHoliday,nthWeekday} from '../lib/holidays';
import {seedState,occurrencesOn} from '../lib/model';

test('datas fixas do Brasil, Pernambuco e Recife',()=>{
 const dates=['2027-01-01','2027-03-06','2027-04-21','2027-05-01','2027-06-24','2027-07-16','2027-09-07','2027-10-12','2027-11-02','2027-11-15','2027-11-20','2027-12-08','2027-12-25'];
 for(const date of dates)assert.ok(isHoliday(date),date);
 assert.equal(calendarDatesOn('2027-03-06')[0].scope,'Pernambuco');
 for(const date of ['2027-06-24','2027-07-16','2027-12-08'])assert.equal(calendarDatesOn(date)[0].scope,'Recife');
});
test('Páscoa, Paixão de Cristo, Carnaval e Corpus Christi em 2027 e 2028',()=>{
 assert.equal(easterDate(2027),'2027-03-28');
 assert.equal(easterDate(2028),'2028-04-16');
 assert.ok(isHoliday('2027-03-26'));
 assert.ok(isHoliday('2028-04-14'));
 assert.equal(calendarDatesOn('2027-03-26').filter(x=>x.kind==='holiday').length,1);
 for(const date of ['2027-02-08','2027-02-09','2027-02-10','2027-05-27','2027-05-28','2027-11-01']) {
  assert.ok(calendarDatesOn(date).some(x=>x.kind==='optional'));
  assert.equal(isHoliday(date),false);
 }
});
test('datas comemorativas móveis e sobreposição com feriado',()=>{
 assert.equal(nthWeekday(2027,5,0,2),'2027-05-09');
 assert.equal(nthWeekday(2027,8,0,2),'2027-08-08');
 assert.equal(calendarDatesOn('2027-05-09')[0].name,'Dia das Mães');
 assert.ok(!isHoliday('2027-03-12'));
 assert.equal(calendarDatesOn('2027-10-12').length,2);
 assert.equal(calendarDatesOn('2027-10-12')[0].kind,'holiday');
});
test('datas são informação visual, não entram nos compromissos',()=>{
 const state=seedState();
 const before=JSON.stringify(state);
 for(const date of calendarYear(2027).keys())calendarDatesOn(date);
 assert.equal(JSON.stringify(state),before);
 assert.ok(!occurrencesOn(state,'2027-06-24').some(o=>o.task.title==='São João'));
 assert.ok(occurrencesOn(state,'2027-06-24').some(o=>o.task.title==='Academia'));
});
