import {
  uid,
  validDay,
  type Group,
  type PlannerState,
  type Task,
  type Repeat
} from './model';

export const SHARED_GROUP: Group = {
  id: '__shared__',
  name: 'Colaborações',
  color: '#2A929C'
};

export const isSharedId = (id: string) =>
  id.startsWith('shared:');

export const makeSharedId = () =>
  'shared:' + uid();

export const sharedKey = (key: string) =>
  isSharedId(key.split('@')[0]);

export type Membership = {
  owner_id: string;
  member_id: string;
  display_name: string;
  active: boolean;
};

export type SharedRow = {
  id: string;
  owner_id: string;
  author_id: string;
  task: Task;
  completed: string[];
  skipped: string[];
  revision: number;
};

export type SharedContent = Pick<
  SharedRow,
  'task' | 'completed' | 'skipped'
>;

export const contributorState = (): PlannerState => ({
  groups: [SHARED_GROUP],
  tasks: [],
  completed: [],
  skipped: [],
  theme: 'light'
});

const repeats: Repeat[] = [
  'none',
  'daily',
  'weekdays',
  'weekly',
  'biweekly',
  'monthly'
];

const timeOk = (v: unknown): v is string =>
  typeof v === 'string' &&
  (/^([01]\d|2[0-3]):[0-5]\d$/.test(v) || v === '');

const str = (v: unknown, max: number) =>
  typeof v === 'string' ? v.slice(0, max) : '';

const taskKeys = (
  items: unknown,
  id: string
): string[] =>
  Array.isArray(items)
    ? [
        ...new Set(
          items.filter(
            (x): x is string =>
              typeof x === 'string' &&
              x.startsWith(id + '@') &&
              (
                x === id + '@pending' ||
                validDay(x.slice(id.length + 1))
              )
          )
        )
      ].sort()
    : [];

export function normalizeSharedTask(
  input: unknown,
  id: string
): Task | null {

  if (
    !input ||
    typeof input !== 'object' ||
    !/^shared:[a-zA-Z0-9-]{10,100}$/.test(id)
  ) {
    return null;
  }

  const v = input as Partial<Task>;

  const title = str(v.title, 500).trim();

  if (!title) return null;

  const date =
    typeof v.date === 'string' && validDay(v.date)
      ? v.date
      : null;

  const time =
    date && timeOk(v.time)
      ? v.time
      : '';

  const endTime =
    time &&
    timeOk(v.endTime) &&
    v.endTime > time
      ? v.endTime
      : '';

  const repeat =
    date && repeats.includes(v.repeat as Repeat)
      ? (v.repeat as Repeat)
      : 'none';

  const weekdays = Array.isArray(v.weekdays)
    ? [
        ...new Set(
          v.weekdays.filter(
            d => Number.isInteger(d) && d >= 0 && d <= 6
          )
        )
      ]
    : [];

  const durationDays =
    date && Number.isFinite(v.durationDays)
      ? Math.max(
          1,
          Math.min(31, Math.trunc(v.durationDays!))
        )
      : 1;

  const until =
    date &&
    repeat !== 'none' &&
    typeof v.until === 'string' &&
    validDay(v.until) &&
    v.until >= date
      ? v.until
      : null;

  const reminder =
    date &&
    [0, 15, 30, 60, 1440].includes(v.reminder as number)
      ? v.reminder!
      : null;

  const subtasks = Array.isArray(v.subtasks)
    ? v.subtasks
        .slice(0, 200)
        .filter(
          t =>
            t &&
            typeof t.id === 'string' &&
            typeof t.title === 'string'
        )
        .map(t => ({
          id: str(t.id, 120),
          title: str(t.title, 500),
          done: t.done === true
        }))
    : [];

  return {
    id,
    title,
    groupId: SHARED_GROUP.id,
    date,
    time,
    endTime,
    durationDays,
    repeat,
    weekdays,
    until,

    priority:
      v.priority === 'high' ? 'high' : 'normal',

    notes: str(v.notes, 20000),

    location: str(v.location, 500),

    reminder,

    createdAt:
      typeof v.createdAt === 'string'
        ? str(v.createdAt, 60)
        : '2027-01-01T00:00:00Z',

    subtasks
  };
}

export function normalizeSharedRow(
  value: unknown
): SharedRow | null {

  if (!value || typeof value !== 'object') {
    return null;
  }

  const r = value as SharedRow;

  if (
    typeof r.id !== 'string' ||
    typeof r.owner_id !== 'string' ||
    typeof r.author_id !== 'string' ||
    !Number.isSafeInteger(r.revision) ||
    r.revision < 0
  ) {
    return null;
  }

  const task = normalizeSharedTask(r.task, r.id);

  if (!task) return null;

  return {
    id: r.id,
    owner_id: r.owner_id,
    author_id: r.author_id,
    task,
    completed: taskKeys(r.completed, r.id),
    skipped: taskKeys(r.skipped, r.id),
    revision: r.revision
  };
}

export function personalOnly(
  state: PlannerState
): PlannerState {

  return {
    ...state,

    groups: state.groups.filter(
      g => g.id !== SHARED_GROUP.id
    ),

    tasks: state.tasks.filter(
      t => !isSharedId(t.id)
    ),

    completed: state.completed.filter(
      k => !sharedKey(k)
    ),

    skipped: state.skipped.filter(
      k => !sharedKey(k)
    )
  };
}

export function mergeShared(
  personal: PlannerState,
  rows: SharedRow[],
  showGroup = true
): PlannerState {

  const base = personalOnly(personal);

  return {
    ...base,

    groups: showGroup
      ? [...base.groups, SHARED_GROUP]
      : base.groups,

    tasks: [
      ...base.tasks,
      ...rows.map(r => r.task)
    ],

    completed: [
      ...base.completed,
      ...rows.flatMap(r => r.completed)
    ],

    skipped: [
      ...base.skipped,
      ...rows.flatMap(r => r.skipped)
    ]
  };
}

export function sharedContent(
  state: PlannerState,
  task: Task
): SharedContent | null {

  const normalized = normalizeSharedTask(
    task,
    task.id
  );

  return normalized
    ? {
        task: normalized,

        completed: taskKeys(
          state.completed,
          task.id
        ),

        skipped: taskKeys(
          state.skipped,
          task.id
        )
      }
    : null;
}

export const contentEquals = (
  row: SharedRow,
  content: SharedContent
) =>
  JSON.stringify({
    task: row.task,
    completed: row.completed,
    skipped: row.skipped
  }) === JSON.stringify(content);

export function sharedDiff(
  state: PlannerState,
  rows: ReadonlyMap<string, SharedRow>
) {

  const entries = new Map<
    string,
    SharedContent
  >();

  for (
    const task of state.tasks.filter(
      t => isSharedId(t.id)
    )
  ) {

    const content = sharedContent(state, task);

    if (content) {
      entries.set(task.id, content);
    }
  }

  return {

    inserts: [...entries].filter(
      ([id]) => !rows.has(id)
    ),

    updates: [...entries].filter(
      ([id, content]) =>
        rows.has(id) &&
        !contentEquals(rows.get(id)!, content)
    ),

    deletes: [...rows.values()].filter(
      r => !entries.has(r.id)
    )

  };
}