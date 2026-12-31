export type Group = {
  id: string;
  name: string;
  color: string;
};

export type Repeat =
  | 'none'
  | 'daily'
  | 'weekdays'
  | 'weekly'
  | 'biweekly'
  | 'monthly';

export type Priority = 'normal' | 'high';

export type Task = {
  id: string;
  title: string;
  groupId: string;
  date: string | null;
  time: string;
  endTime: string;
  durationDays: number;
  repeat: Repeat;
  weekdays: number[];
  until: string | null;
  priority: Priority;
  notes: string;
  location: string;
  reminder: number | null;
  createdAt: string;

  subtasks?: {
    id: string;
    title: string;
    done: boolean;
  }[];
};

export type PlannerState = {
  groups: Group[];
  tasks: Task[];
  completed: string[];
  skipped: string[];
  theme: 'light' | 'dark';
};

export type Occurrence = {
  task: Task;
  date: string;
  startDate: string;
  key: string;
  continuation: boolean;
};


// CONFIGURAÇÕES DE DATA E HORÁRIO

export const DAY = 86400000;

export const TZ = 'America/Recife';

export const asUTC = (d: string) =>
  new Date(d + 'T00:00:00Z');

export const validDay = (d: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(d) &&
  !isNaN(asUTC(d).getTime()) &&
  asUTC(d).toISOString().slice(0, 10) === d;

export const dateStr = (d: Date) =>
  d.toISOString().slice(0, 10);

export const addDays = (d: string, n: number) =>
  dateStr(
    new Date(asUTC(d).getTime() + n * DAY)
  );

export const diffDays = (a: string, b: string) =>
  Math.round(
    (asUTC(a).getTime() - asUTC(b).getTime()) / DAY
  );

export const weekday = (d: string) =>
  asUTC(d).getUTCDay();

export const today = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(now);

export const weekStart = (d: string) =>
  addDays(d, -((weekday(d) + 6) % 7));

export const monthStart = (d: string) =>
  d.slice(0, 7) + '-01';

export const addMonths = (
  d: string,
  n: number
) => {

  const x = asUTC(monthStart(d));

  x.setUTCMonth(x.getUTCMonth() + n);

  return dateStr(x);
};

export const monthEnd = (d: string) =>
  addDays(addMonths(d, 1), -1);

export const formatDate = (
  d: string,
  opts: Intl.DateTimeFormatOptions = {
    day: 'numeric',
    month: 'short'
  }
) =>
  new Intl.DateTimeFormat('pt-BR', {
    ...opts,
    timeZone: 'UTC'
  }).format(asUTC(d));


// IDENTIFICADORES

export const uid = () =>
  typeof crypto !== 'undefined' &&
  'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now();

export const occurrenceKey = (
  task: Task,
  date: string
) =>
  task.id + '@' + date;

export const pendingKey = (id: string) =>
  id + '@pending';


// RECORRÊNCIA DOS COMPROMISSOS

export function startsOn(
  task: Task,
  d: string
): boolean {

  if (
    !task.date ||
    d < task.date ||
    (task.until && d > task.until)
  ) {
    return false;
  }

  const elapsed = diffDays(d, task.date);

  switch (task.repeat) {

    case 'none':
      return elapsed === 0;

    case 'daily':
      return true;

    case 'weekdays':
      return weekday(d) >= 1 && weekday(d) <= 5;

    case 'weekly':
      return (
        task.weekdays.length
          ? task.weekdays
          : [weekday(task.date)]
      ).includes(weekday(d));

    case 'biweekly':
      return elapsed % 14 === 0;

    case 'monthly':
      return (
        Number(d.slice(8)) ===
        Math.min(
          Number(task.date.slice(8)),
          Number(monthEnd(d).slice(8))
        )
      );
  }
}


// COMPROMISSOS DE UM DIA ESPECÍFICO

export function occurrencesOn(
  state: PlannerState,
  date: string
): Occurrence[] {

  const rows: Occurrence[] = [];

  for (const task of state.tasks) {

    if (!task.date) continue;

    for (
      let back = 0;
      back < Math.max(
        1,
        Math.min(task.durationDays, 31)
      );
      back++
    ) {

      const startDate = addDays(date, -back);

      if (startsOn(task, startDate)) {

        const key = occurrenceKey(
          task,
          startDate
        );

        if (!state.skipped.includes(key)) {

          rows.push({
            task,
            date,
            startDate,
            key,
            continuation: back > 0
          });
        }
      }
    }
  }

  return rows.sort(
    (a, b) =>
      a.task.time.localeCompare(b.task.time) ||
      a.task.title.localeCompare(b.task.title)
  );
}


// COMPROMISSOS EM UM INTERVALO

export function rangeOccurrences(
  state: PlannerState,
  start: string,
  end: string
): Occurrence[] {

  const rows: Occurrence[] = [];

  for (
    let d = start;
    d <= end;
    d = addDays(d, 1)
  ) {

    rows.push(
      ...occurrencesOn(state, d)
    );
  }

  return rows;
}


// CRIAR COMPROMISSOS OU DEMANDAS

export function newTask(
  partial: Partial<Task> = {}
): Task {

  return {
    id: uid(),
    title: '',
    groupId: 'pessoal',
    date: null,
    time: '',
    endTime: '',
    durationDays: 1,
    repeat: 'none',
    weekdays: [],
    until: null,
    priority: 'normal',
    notes: '',
    location: '',
    reminder: null,
    subtasks: [],
    createdAt: new Date().toISOString(),

    ...partial
  };
}


// ESTADO INICIAL PARA NOVAS CONTAS

export function seedState(): PlannerState {

  return {

    groups: [

      {
        id: 'fitness',
        name: 'Fitness',
        color: '#23845A'
      },

      {
        id: 'rb',
        name: 'RB',
        color: '#3678DF'
      },

      {
        id: 'pessoal',
        name: 'Pessoal',
        color: '#8764CE'
      },

      {
        id: 'familia',
        name: 'Família',
        color: '#D36791'
      },

      {
        id: 'financeiro',
        name: 'Financeiro',
        color: '#BF861E'
      },

      {
        id: 'saude',
        name: 'Saúde',
        color: '#D65C51'
      }

    ],

    tasks: [],

    completed: [],

    skipped: [],

    theme: 'light'

  };
}


// CÁLCULO DOS LEMBRETES

export function dueAt(
  task: Task,
  startDate: string
): number | null {

  if (task.reminder === null) {

    return null;
  }

  const start = new Date(
    startDate +
    'T' +
    (task.time || '08:00') +
    ':00-03:00'
  ).getTime();

  return start - task.reminder * 60000;
}


// COMPROMISSOS FAMILIARES

export function upcomingFamily(
  state: PlannerState,
  from: string,
  days = 90
) {

  return rangeOccurrences(
    state,
    from,
    addDays(from, days)
  ).filter(
    x =>
      x.task.groupId === 'familia' &&
      !x.continuation
  );
}