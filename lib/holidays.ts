/**
 * Datas informativas do Argus Planner, separadas de Task/PlannerState.
 * Região: Brasil + Pernambuco + Recife.
 * Feriados nacionais/móveis: Portaria MGI 10.334/2026 (calendário 2027).
 * https://www.in.gov.br/en/web/dou/-/portaria-mgi-n-10.334-de-28-de-dezembro-de-2026-753080987
 * Data Magna: Lei estadual PE 16.059/2017.
 * Recife: Lei municipal 9.777/1967.
 * https://www2.recife.pe.gov.br/servico/feriados-municipais
 *
 * Pontos facultativos não são feriados gerais. As datas projetadas
 * para outros anos devem ser conferidas nas portarias anuais.
 */
import {addDays,weekday,validDay} from './model';

export type CalendarDateKind = 'holiday' | 'optional' | 'commemorative';
export type CalendarDate = {
  id: string;
  date: string;
  name: string;
  shortName: string;
  kind: CalendarDateKind;
  scope: 'Brasil' | 'Pernambuco' | 'Recife' | 'Administração federal' | 'Comemorativa';
  note?: string;
};

const pad = (n:number)=>String(n).padStart(2,'0');
const fixed = (year:number,month:number,day:number)=>`${year}-${pad(month)}-${pad(day)}`;

// Algoritmo gregoriano de Meeus/Jones/Butcher para a Páscoa ocidental.
export function easterDate(year:number):string{
  const a=year%19, b=Math.floor(year/100), c=year%100,
    d=Math.floor(b/4), e=b%4, f=Math.floor((b+8)/25),
    g=Math.floor((b-f+1)/3), h=(19*a+b-d-g+15)%30,
    i=Math.floor(c/4), k=c%4, l=(32+2*e+2*i-h-k)%7,
    m=Math.floor((a+11*h+22*l)/451), n=h+l-7*m+114;
  return fixed(year,Math.floor(n/31),n%31+1);
}

export function nthWeekday(year:number,month:number,weekDay:number,n:number):string{
  const first=fixed(year,month,1);
  return addDays(first,(weekDay-weekday(first)+7)%7+(n-1)*7);
}

type DateInput = Omit<CalendarDate,'id'|'shortName'> & {shortName?:string};
const cache=new Map<number,ReadonlyMap<string,readonly CalendarDate[]>>();
const rank:Record<CalendarDateKind,number>={holiday:0,optional:1,commemorative:2};

export function calendarYear(year:number):ReadonlyMap<string,readonly CalendarDate[]>{
  const existing=cache.get(year); if(existing)return existing;
  const result=new Map<string,CalendarDate[]>();
  if(!Number.isInteger(year)||year<1900||year>2199)return result;
  const add=(event:DateInput)=>{
    const row:CalendarDate={...event,shortName:event.shortName||event.name,id:`${event.date}:${event.kind}:${event.scope}:${event.name}`};
    const day=result.get(row.date)||[];
    if(!day.some(x=>x.id===row.id))result.set(row.date,[...day,row].sort((a,b)=>rank[a.kind]-rank[b.kind]));
  };
  const national=(month:number,day:number,name:string,shortName=name)=>add({date:fixed(year,month,day),name,shortName,kind:'holiday',scope:'Brasil'});
  national(1,1,'Confraternização Universal','Ano Novo');
  national(4,21,'Tiradentes');
  national(5,1,'Dia do Trabalho');
  national(9,7,'Independência do Brasil','Independência');
  national(10,12,'Nossa Senhora Aparecida','N. Sra. Aparecida');
  national(11,2,'Finados');
  national(11,15,'Proclamação da República','República');
  if(year>=2024)national(11,20,'Dia Nacional de Zumbi e da Consciência Negra','Consciência Negra');
  national(12,25,'Natal');

  if(year>=2017)add({date:fixed(year,3,6),name:'Data Magna de Pernambuco',shortName:'Data Magna PE',kind:'holiday',scope:'Pernambuco'});
  add({date:fixed(year,6,24),name:'São João',kind:'holiday',scope:'Recife'});
  add({date:fixed(year,7,16),name:'Nossa Senhora do Carmo — Padroeira do Recife',shortName:'N. Sra. do Carmo',kind:'holiday',scope:'Recife'});
  add({date:fixed(year,12,8),name:'Nossa Senhora da Conceição',shortName:'N. Sra. Conceição',kind:'holiday',scope:'Recife'});
  const easter=easterDate(year);
  // A Paixão de Cristo também consta da lei municipal do Recife.
  // Uma única entrada evita duplicar a mesma data no calendário.
  add({date:addDays(easter,-2),name:'Sexta-feira da Paixão',shortName:'Sexta-feira Santa',kind:'holiday',scope:'Recife',note:'Também consta no calendário federal.'});

  const official=year===2027||year===2026;
  const optional=(date:string,name:string,shortName=name,note?:string)=>add({date,name,shortName,kind:'optional',scope:'Administração federal',note:[note,official?'Conforme calendário federal do ano.':'Data usual projetada; confirmar portaria anual.'].filter(Boolean).join(' ')});
  optional(addDays(easter,-48),'Carnaval — segunda-feira','Carnaval');
  optional(addDays(easter,-47),'Carnaval — terça-feira','Carnaval');
  optional(addDays(easter,-46),'Quarta-feira de Cinzas','Cinzas','Até as 14h.');
  optional(addDays(easter,60),'Corpus Christi');
  optional(fixed(year,12,24),'Véspera de Natal','Véspera de Natal','Após as 13h.');
  optional(fixed(year,12,31),'Véspera de Ano Novo','Véspera de Ano Novo','Após as 13h.');
  if(year===2027){
    optional('2027-05-28','Ponto facultativo após Corpus Christi','Ponto facultativo');
    optional('2027-11-01','Dia do Servidor Público federal (transferido)','Servidor Público');
  }else if(year===2026){
    optional('2026-04-20','Ponto facultativo antes de Tiradentes','Ponto facultativo');
    optional('2026-06-05','Ponto facultativo após Corpus Christi','Ponto facultativo');
    optional('2026-10-28','Dia do Servidor Público federal','Servidor Público');
  }else{
    optional(fixed(year,10,28),'Dia do Servidor Público federal','Servidor Público','Pode ser transferido.');
  }

  // Datas comemorativas selecionadas — não são automaticamente feriados.
  const comm=(date:string,name:string,shortName=name,scope:CalendarDate['scope']='Comemorativa')=>add({date,name,shortName,kind:'commemorative',scope});
  comm(fixed(year,1,6),'Dia de Reis');
  comm(fixed(year,2,14),'Dia de São Valentim','São Valentim');
  comm(fixed(year,3,8),'Dia Internacional da Mulher','Dia da Mulher');
  comm(fixed(year,3,12),'Aniversário do Recife','Aniversário do Recife','Recife');
  comm(fixed(year,3,15),'Dia do Consumidor');
  comm(easter,'Páscoa');
  comm(fixed(year,4,7),'Dia Mundial da Saúde','Dia da Saúde');
  comm(fixed(year,4,22),'Dia da Terra');
  comm(nthWeekday(year,5,0,2),'Dia das Mães');
  comm(fixed(year,6,5),'Dia Mundial do Meio Ambiente','Meio Ambiente');
  comm(fixed(year,6,12),'Dia dos Namorados');
  comm(fixed(year,6,13),'Santo Antônio');
  comm(fixed(year,6,29),'São Pedro');
  comm(fixed(year,7,20),'Dia do Amigo');
  comm(nthWeekday(year,8,0,2),'Dia dos Pais');
  comm(fixed(year,8,11),'Dia do Estudante');
  comm(fixed(year,8,27),'Dia do Psicólogo');
  comm(fixed(year,9,10),'Dia Mundial de Prevenção do Suicídio','Prevenção do Suicídio');
  comm(fixed(year,9,15),'Dia do Cliente');
  comm(fixed(year,10,10),'Dia Mundial da Saúde Mental','Saúde Mental');
  comm(fixed(year,10,12),'Dia das Crianças');
  comm(fixed(year,10,15),'Dia do Professor');
  comm(fixed(year,10,18),'Dia do Médico');
  comm(fixed(year,10,31),'Halloween');
  comm(fixed(year,11,19),'Dia da Bandeira');
  comm(fixed(year,12,10),'Dia dos Direitos Humanos','Direitos Humanos');
  cache.set(year,result);
  return result;
}

export function calendarDatesOn(date:string):readonly CalendarDate[]{
  if(!validDay(date))return [];
  return calendarYear(Number(date.slice(0,4))).get(date)||[];
}

export function isHoliday(date:string):boolean{
  return calendarDatesOn(date).some(item=>item.kind==='holiday');
}
