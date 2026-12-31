import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seedState,occurrencesOn,startsOn,newTask,rangeOccurrences,dueAt,addDays,pendingKey} from '../lib/model';
test('fins de semana alternados completos durante todo 2027',()=>{
 const s=seedState();
 for(let i=0;i<26;i++){
  const sat=addDays('2027-01-02',i*14), sun=addDays(sat,1);
  const first=occurrencesOn(s,sat).find(o=>o.task.id==='filha');
  const second=occurrencesOn(s,sun).find(o=>o.task.id==='filha');
  assert.ok(first);assert.ok(second);assert.equal(first.key,second.key);assert.equal(second.continuation,true);
  assert.ok(!occurrencesOn(s,addDays(sat,7)).some(o=>o.task.id==='filha'));
 }
 assert.equal(rangeOccurrences(s,'2027-01-01','2027-12-31').filter(o=>o.task.id==='filha'&&!o.continuation).length,26);
});
test('Fitness recorrente em dias corretos',()=>{
 const s=seedState();
 assert.ok(occurrencesOn(s,'2027-01-04').some(o=>o.task.id==='academia'));
 assert.ok(occurrencesOn(s,'2027-01-05').some(o=>o.task.id==='boxe'));
 assert.ok(!occurrencesOn(s,'2027-01-06').some(o=>o.task.id==='boxe'));
 assert.ok(occurrencesOn(s,'2027-01-07').some(o=>o.task.id==='boxe'));
 assert.ok(!occurrencesOn(s,'2027-01-09').some(o=>o.task.id==='academia'));
});
test('demandas sem data não aparecem no calendário',()=>{
 const s=seedState(); const pending=s.tasks.filter(t=>!t.date);
 assert.equal(pending.length,2);assert.ok(!occurrencesOn(s,'2027-01-04').some(o=>o.task.id==='plano'));
 assert.equal(pendingKey('cartao'),'cartao@pending');
});
test('recorrência mensal ajusta mês curto',()=>{
 const t=newTask({date:'2027-01-31',repeat:'monthly'});
 assert.ok(startsOn(t,'2027-02-28'));assert.ok(startsOn(t,'2027-03-31'));assert.ok(!startsOn(t,'2027-03-30'));
});
test('lembrete usa fuso UTC-03 e 08h para dia inteiro',()=>{
 const t=newTask({date:'2027-01-02',reminder:0});
 assert.equal(new Date(dueAt(t,'2027-01-02')!).toISOString(),'2027-01-02T11:00:00.000Z');
});
test('excluir ocorrência não afeta próxima e remove sábado/domingo',()=>{
 const s=seedState();s.skipped=['filha@2027-01-02'];
 assert.ok(!occurrencesOn(s,'2027-01-02').some(o=>o.task.id==='filha'));
 assert.ok(!occurrencesOn(s,'2027-01-03').some(o=>o.task.id==='filha'));
 assert.ok(occurrencesOn(s,'2027-01-16').some(o=>o.task.id==='filha'));
});
