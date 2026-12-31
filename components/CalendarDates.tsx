import {calendarDatesOn,isHoliday,type CalendarDate} from '@/lib/holidays';

const kindLabel=(item:CalendarDate)=>{
  if(item.kind==='holiday')return 'Feriado · '+item.scope;
  if(item.kind==='optional')return 'Ponto facultativo federal';
  return 'Data comemorativa';
};

/** Marca visual do dia; não altera os compromissos. */
export function CalendarDayNumber({date,active=false}:{date:string;active?:boolean}){
  return <span className={'calendar-day-number'+(active?' today-number':'')+(isHoliday(date)?' holiday-number':'')}>{Number(date.slice(8))}</span>;
}

/** Versão de leitura compacta para as células semanais/mensais. */
export function CalendarDateLabels({date,compact=false}:{date:string;compact?:boolean}){
  const items=calendarDatesOn(date);
  if(!items.length)return null;
  return <span className={'calendar-date-labels'+(compact?' compact-date-labels':'')}>
    {items.map(item=><span key={item.id} className={'calendar-date-label date-'+item.kind} title={kindLabel(item)+': '+item.name+(item.note?' — '+item.note:'')} aria-label={kindLabel(item)+': '+item.name}>
      {compact?item.shortName:item.name}
    </span>)}
  </span>;
}

/** Nome completo quando o usuário seleciona o dia. */
export function CalendarDayDetails({date}:{date:string}){
  const items=calendarDatesOn(date);
  if(!items.length)return null;
  return <div className="calendar-day-details">
    {items.map(item=><div key={item.id} className={'calendar-day-detail date-'+item.kind}>
      <span className="calendar-date-dot" aria-hidden="true"/>
      <div><strong>{item.name}</strong><small>{kindLabel(item)}{item.note?' · '+item.note:''}</small></div>
    </div>)}
  </div>;
}
