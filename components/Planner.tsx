'use client';

import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode
} from 'react';

import type { Session } from '@supabase/supabase-js';

import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock3,
  ClipboardList,
  Cloud,
  CloudOff,
  Download,
  Ellipsis,
  House,
  Inbox,
  LogOut,
  MapPin,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  Trash2,
  X,
  Bell,
  LayoutGrid
} from 'lucide-react';

import { supabase } from '@/lib/supabase';

import {
  CalendarDayNumber,
  CalendarDateLabels,
  CalendarDayDetails
} from './CalendarDates';

import {
  SHARED_GROUP,
  isSharedId,
  makeSharedId,
  personalOnly,
  mergeShared,
  contributorState,
  type Membership,
  type SharedRow
} from '@/lib/collaboration';

import {
  getMembership,
  getMembers,
  getSharedRows,
  syncShared
} from '@/lib/collaboration-store';

import {
  addDays,
  addMonths,
  formatDate,
  monthStart,
  newTask,
  occurrencesOn,
  pendingKey,
  seedState,
  today,
  uid,
  weekStart,
  weekday,
  validDay,
  type Group,
  type Occurrence,
  type PlannerState,
  type Task,
  type Repeat
} from '@/lib/model';

type Page = 'home' | 'calendar' | 'pending' | 'settings';
type View = 'day' | 'week' | 'month';

const REPEATS: Record<Repeat, string> = {
  none: 'Não repetir',
  daily: 'Todos os dias',
  weekdays: 'Segunda a sexta',
  weekly: 'Semanal',
  biweekly: 'A cada 14 dias',
  monthly: 'Todo mês'
};

const WEEK = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];

const dayOptions = [1, 2, 3, 4, 5, 6, 0];

const STORE = 'argus-planner-v1';

const COLORS = [
  '#23845A',
  '#3678DF',
  '#8764CE',
  '#D36791',
  '#BF861E',
  '#D65C51',
  '#2A929C',
  '#68778E'
];

function cleanState(value: unknown): PlannerState | null {
  const s = value as PlannerState;

  if (
    !s ||
    !Array.isArray(s.groups) ||
    !Array.isArray(s.tasks) ||
    !Array.isArray(s.completed)
  ) {
    return null;
  }

  return {
    ...s,
    skipped: Array.isArray(s.skipped) ? s.skipped : [],
    theme: s.theme === 'dark' ? 'dark' : 'light'
  };
}

const capitalize = (s: string) =>
  s.charAt(0).toUpperCase() + s.slice(1);

function Chip({ group }: { group?: Group }) {
  return (
    <span
      className="chip"
      style={{
        color: group?.color || '#68778E',
        backgroundColor: (group?.color || '#68778E') + '18'
      }}
    >
      <i style={{ background: group?.color || '#68778E' }} />
      {group?.name || 'Sem grupo'}
    </span>
  );
}

function Empty({
  icon = Inbox,
  title,
  text,
  action
}: {
  icon?: typeof Inbox;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  const Icon = icon;

  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={22} />
      </div>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export default function Planner() {
  const [state, setState] = useState<PlannerState | null>(null);
  const [session, setSession] = useState<Session | null>(null);

  const [membership, setMembership] =
    useState<Membership | null>(null);

  const [members, setMembers] = useState<Membership[]>([]);

  const [accessRevoked, setAccessRevoked] = useState(false);

  const membershipRef = useRef<Membership | null>(null);

  const sharedSnapshot = useRef(new Map<string, SharedRow>());
  const sharedAuthors = useRef(new Map<string, string>());

  const lastPersonal = useRef('');
  const stateRef = useRef<PlannerState | null>(null);
  const refreshBusy = useRef(false);
  const editGeneration = useRef(0);
  const editorOpen = useRef(false);

  const [authReady, setAuthReady] = useState(!supabase);
  const [sync, setSync] = useState('Carregando');

  const [page, setPage] = useState<Page>('home');
  const [view, setView] = useState<View>('week');
  const [selected, setSelected] = useState(today);

  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);

  const [editor, setEditor] = useState<Task | null>(null);

  const [editingOccurrence, setEditingOccurrence] =
    useState<Occurrence | null>(null);

  const [groupEditor, setGroupEditor] =
    useState<Group | null>(null);

  const [toast, setToast] = useState('');
  const [showDone, setShowDone] = useState(false);

  const [pushStatus, setPushStatus] =
    useState('Não ativadas');

  const [installPrompt, setInstallPrompt] =
    useState<any>(null);

  const [clock, setClock] = useState(today);

  const loadedUser = useRef<string | null>(null);
  const lastSaved = useRef('');
  const currentUser = useRef<string | null>(null);

  const saveChain = useRef<Promise<void>>(Promise.resolve());

  const importRef = useRef<HTMLInputElement>(null);

  editorOpen.current = !!editor;

  // Autenticação

  useEffect(() => {
    if (!supabase) {
      let value: PlannerState | null = null;

      try {
        value = cleanState(
          JSON.parse(localStorage.getItem(STORE) || 'null')
        );
      } catch {}

      setState(value || seedState());
      setSync('Neste dispositivo');
    } else {
      supabase.auth.getSession().then(({ data }) => {
        setSession(data.session);
        setAuthReady(true);
      });

      const {
        data: { subscription }
      } = supabase.auth.onAuthStateChange((_event, next) => {
        setSession(next);
        setAuthReady(true);
      });

      return () => subscription.unsubscribe();
    }
  }, []);

  // Carregamento da agenda e identificação do colaborador

  useEffect(() => {
    if (!supabase) return;

    if (!session) {
      setState(null);
      setMembership(null);
      setMembers([]);
      setAccessRevoked(false);
      setEditor(null);
      setEditingOccurrence(null);
      setGroupEditor(null);

      membershipRef.current = null;
      loadedUser.current = null;
      currentUser.current = null;

      sharedSnapshot.current = new Map();
      sharedAuthors.current = new Map();

      lastPersonal.current = '';
      lastSaved.current = '';

      return;
    }

    const id = session.user.id;
    currentUser.current = id;

    if (loadedUser.current === id) return;

    let canceled = false;

    loadedUser.current = null;

    setState(null);
    setMembership(null);
    setMembers([]);
    setAccessRevoked(false);
    setEditor(null);
    setEditingOccurrence(null);
    setGroupEditor(null);
    setSync('Carregando');

    sharedSnapshot.current = new Map();
    sharedAuthors.current = new Map();

    lastPersonal.current = '';
    lastSaved.current = '';

    const client = supabase;

    void (async () => {
      try {
        const member = await getMembership(client, id);

        if (canceled) return;

        membershipRef.current = member;
        setMembership(member);

        if (member && !member.active) {
          setAccessRevoked(true);
          setSync('Acesso suspenso');
          return;
        }

        let base: PlannerState;
        let ownDoc = false;

        if (member) {
          // Colaborador não acessa a agenda particular de Kaio.
          base = contributorState();
        } else {
          const { data, error } = await client
            .from('planner_states')
            .select('state')
            .eq('user_id', id)
            .maybeSingle();

          if (error) throw error;

          base = personalOnly(
            cleanState(data?.state) || seedState()
          );

          ownDoc = !!data;

          const list = await getMembers(client, id);

          if (canceled) return;

          setMembers(list);
        }

        const rows = await getSharedRows(
          client,
          member?.owner_id || id
        );

        if (canceled) return;

        sharedSnapshot.current = new Map(
          rows.map(r => [r.id, r])
        );

        sharedAuthors.current = new Map(
          rows.map(r => [r.id, r.author_id])
        );

        const merged = mergeShared(base, rows, true);

        lastPersonal.current = ownDoc
          ? JSON.stringify(personalOnly(base))
          : '';

        lastSaved.current = member || ownDoc
          ? JSON.stringify(merged)
          : '';

        loadedUser.current = id;
        stateRef.current = merged;

        setState(merged);
        setSync('Sincronizado');
      } catch {
        if (!canceled) {
          setSync('Falha ao carregar');

          setToast(
            'Não foi possível carregar a agenda. Verifique a atualização SQL de colaboradores.'
          );
        }
      }
    })();

    return () => {
      canceled = true;
    };
  }, [session?.user.id]);

  // Salvamento e sincronização

  useEffect(() => {
    stateRef.current = state;

    if (!state) return;

    document.documentElement.classList.toggle(
      'dark',
      state.theme === 'dark'
    );

    if (!supabase) {
      try {
        localStorage.setItem(
          STORE,
          JSON.stringify(state)
        );

        setSync('Neste dispositivo');
      } catch {
        setSync('Falha ao salvar');
      }

      return;
    }

    const id = session?.user.id;

    if (
      !id ||
      loadedUser.current !== id ||
      accessRevoked
    ) {
      return;
    }

    const serialized = JSON.stringify(state);

    if (serialized === lastSaved.current) return;

    setSync('Salvando…');

    const client = supabase;
    const member = membershipRef.current;

    saveChain.current = saveChain.current
      .catch(() => {})
      .then(async () => {
        if (
          currentUser.current !== id ||
          loadedUser.current !== id ||
          serialized === lastSaved.current
        ) {
          return;
        }

        const isCurrent = () =>
          currentUser.current === id &&
          loadedUser.current === id;

        try {
          const edited = JSON.parse(serialized) as PlannerState;

          if (!member) {
            const personal = personalOnly(edited);

            const serializedPersonal =
              JSON.stringify(personal);

            if (
              serializedPersonal !== lastPersonal.current
            ) {
              const { error } = await client
                .from('planner_states')
                .upsert({
                  user_id: id,
                  state: personal,
                  updated_at: new Date().toISOString()
                });

              if (error) throw error;

              if (!isCurrent()) return;

              lastPersonal.current = serializedPersonal;
            }
          }

          await syncShared(
            client,
            edited,
            sharedSnapshot.current,
            sharedAuthors.current,
            id,
            member,
            isCurrent
          );

          if (!isCurrent()) return;

          lastSaved.current = serialized;

          setSync('Sincronizado');
        } catch (e) {
          if (!isCurrent()) return;

          setSync('Falha ao sincronizar');

          setToast(
            e instanceof Error
              ? e.message
              : 'Falha ao salvar. Verifique a conexão.'
          );
        }
      });
  }, [state, session?.user.id, accessRevoked]);

  // Atualização automática dos compromissos compartilhados

  useEffect(() => {
    if (!supabase || !session) return;

    const client = supabase;
    const id = session.user.id;

    let canceled = false;

    const refresh = async () => {
      if (
        canceled ||
        refreshBusy.current ||
        editorOpen.current ||
        loadedUser.current !== id ||
        !stateRef.current
      ) {
        return;
      }

      const before = stateRef.current;
      const serial = JSON.stringify(before);
      const generation = editGeneration.current;

      if (serial !== lastSaved.current) return;

      refreshBusy.current = true;

      try {
        const member = await getMembership(client, id);

        if (canceled || currentUser.current !== id) return;

        if (member && !member.active) {
          loadedUser.current = null;
          stateRef.current = null;

          setState(null);
          setAccessRevoked(true);

          return;
        }

        const old = membershipRef.current;

        if (member?.owner_id !== old?.owner_id) {
          location.reload();
          return;
        }

        const rows = await getSharedRows(
          client,
          member?.owner_id || id
        );

        const list = member
          ? []
          : await getMembers(client, id);

        if (
          canceled ||
          currentUser.current !== id ||
          editorOpen.current ||
          editGeneration.current !== generation ||
          stateRef.current !== before ||
          lastSaved.current !== serial
        ) {
          return;
        }

        const merged = mergeShared(
          member
            ? {
                ...contributorState(),
                theme: before.theme
              }
            : personalOnly(before),
          rows,
          true
        );

        sharedSnapshot.current = new Map(
          rows.map(r => [r.id, r])
        );

        sharedAuthors.current = new Map(
          rows.map(r => [r.id, r.author_id])
        );

        setMembers(list);

        const next = JSON.stringify(merged);

        if (next !== serial) {
          lastSaved.current = next;
          stateRef.current = merged;

          setState(merged);
        }
      } catch {
        // Falhas de rede não apagam os dados da tela.
      } finally {
        refreshBusy.current = false;
      }
    };

    const timer = setInterval(
      () => void refresh(),
      12000
    );

    const onFocus = () => void refresh();

    window.addEventListener('focus', onFocus);

    return () => {
      canceled = true;

      clearInterval(timer);

      window.removeEventListener('focus', onFocus);
    };
  }, [session?.user.id]);

  useEffect(() => {
    if (!toast) return;

    const timer = setTimeout(
      () => setToast(''),
      3500
    );

    return () => clearTimeout(timer);
  }, [toast]);

  // Instalação e notificações

  useEffect(() => {
    const params = new URLSearchParams(
      window.location.search
    );

    const day = params.get('date');

    if (day && validDay(day)) {
      setSelected(day);
      setPage('calendar');
      setView('day');
    }

    const timer = setInterval(
      () => setClock(today()),
      30000
    );

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js')
        .then(async reg => {
          const sub =
            await reg.pushManager?.getSubscription();

          setPushStatus(
            sub &&
            Notification.permission === 'granted'
              ? 'Ativadas neste aparelho'
              : 'Não ativadas'
          );
        })
        .catch(() => {});
    }

    const onInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event);
    };

    window.addEventListener(
      'beforeinstallprompt',
      onInstall
    );

    return () => {
      clearInterval(timer);

      window.removeEventListener(
        'beforeinstallprompt',
        onInstall
      );
    };
  }, []);

  const isContributor = !!membership;
  const groups = state?.groups || [];
  const canManageGroups = !isContributor;

  const groupOf = (id: string) =>
    groups.find(g => g.id === id);

  const matches = (task: Task) =>
    (filter === 'all' || task.groupId === filter) &&
    (
      !query ||
      (
        task.title +
        ' ' +
        task.notes +
        ' ' +
        (groupOf(task.groupId)?.name || '')
      )
        .toLowerCase()
        .includes(query.toLowerCase())
    );

  const update = (
    fn: (s: PlannerState) => PlannerState
  ) => {
    editGeneration.current++;

    setState(s => (s ? fn(s) : s));
  };

  const toggle = (key: string) =>
    update(s => ({
      ...s,
      completed: s.completed.includes(key)
        ? s.completed.filter(k => k !== key)
        : [...s.completed, key]
    }));

  const openNew = (
    date: string | null,
    groupId = 'pessoal'
  ) => {
    editGeneration.current++;

    setEditingOccurrence(null);

    if (membership) {
      const id = makeSharedId();

      sharedAuthors.current.set(
        id,
        membership.member_id
      );

      setEditor(
        newTask({
          id,
          date,
          groupId: SHARED_GROUP.id
        })
      );
    } else {
      const available = groups.filter(
        g => g.id !== SHARED_GROUP.id
      );

      setEditor(
        newTask({
          date,
          groupId: available.some(g => g.id === groupId)
            ? groupId
            : available[0]?.id || 'pessoal'
        })
      );
    }
  };

  const openEdit = (t: Task, o?: Occurrence) => {
    editGeneration.current++;

    setEditor({ ...t });
    setEditingOccurrence(o || null);
  };

  const saveTask = (t: Task) => {
    if (isSharedId(t.id)) {
      t = {
        ...t,
        groupId: SHARED_GROUP.id
      };
    }

    update(s => ({
      ...s,
      tasks: s.tasks.some(x => x.id === t.id)
        ? s.tasks.map(x => x.id === t.id ? t : x)
        : [...s.tasks, t]
    }));

    setEditor(null);
    setEditingOccurrence(null);
    setToast('Compromisso salvo');
  };

  const removeTask = (id: string) => {
    if (
      !confirm(
        'Excluir este item? Todas as ocorrências serão removidas.'
      )
    ) return;

    update(s => ({
      ...s,
      tasks: s.tasks.filter(t => t.id !== id),
      completed: s.completed.filter(
        k => !k.startsWith(id + '@')
      ),
      skipped: s.skipped.filter(
        k => !k.startsWith(id + '@')
      )
    }));

    setEditor(null);
    setEditingOccurrence(null);
    setToast('Item removido');
  };

  const skipOccurrence = () => {
    if (!editingOccurrence) return;

    update(s => ({
      ...s,
      skipped: [...s.skipped, editingOccurrence.key]
    }));

    setEditor(null);
    setEditingOccurrence(null);

    setToast('Somente esta ocorrência foi removida');
  };

  const rescheduleOccurrence = (task: Task) => {
    if (!editingOccurrence || !task.date) return;

    const shared = isSharedId(editingOccurrence.task.id);

    const id = shared ? makeSharedId() : uid();

    if (shared) {
      const author =
        membership?.member_id ||
        sharedAuthors.current.get(
          editingOccurrence.task.id
        );

      if (!author) {
        setToast(
          'Não foi possível identificar o colaborador.'
        );

        return;
      }

      sharedAuthors.current.set(id, author);
    }

    update(s => ({
      ...s,
      skipped: [...s.skipped, editingOccurrence.key],
      tasks: [
        ...s.tasks,
        {
          ...task,
          id,
          groupId: shared
            ? SHARED_GROUP.id
            : task.groupId,
          repeat: 'none',
          until: null
        }
      ]
    }));

    setEditor(null);
    setEditingOccurrence(null);

    setToast('Apenas esta ocorrência foi reagendada');
  };

  const navigate = (target: Page) => {
    setPage(target);
    setQuery('');
    setFilter('all');
    setSearchOpen(false);

    if (target === 'home') {
      setSelected(clock);
    }
  };

  const notify = async (
    mode: 'enable' | 'disable' | 'test'
  ) => {
    try {
      if (!session || !supabase) {
        throw new Error(
          'Configure o Supabase e entre em sua conta.'
        );
      }

      if (
        !('serviceWorker' in navigator) ||
        !('PushManager' in window) ||
        !('Notification' in window)
      ) {
        throw new Error(
          'Este navegador não oferece suporte a notificações push. No iPhone, instale o app na Tela de Início.'
        );
      }

      const registration =
        await navigator.serviceWorker.ready;

      let sub =
        await registration.pushManager.getSubscription();

      const headers = {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + session.access_token
      };

      if (mode === 'enable') {
        const key =
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

        if (!key) {
          throw new Error(
            'Configure a chave VAPID pública.'
          );
        }

        const permission =
          await Notification.requestPermission();

        if (permission !== 'granted') {
          throw new Error('Permissão não concedida.');
        }

        const padded =
          key + '='.repeat((4 - key.length % 4) % 4);

        const raw = atob(
          padded.replace(/-/g, '+').replace(/_/g, '/')
        );

        const applicationServerKey =
          Uint8Array.from(
            raw,
            c => c.charCodeAt(0)
          );

        sub =
          sub ||
          await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey
          });

        const result = await fetch(
          '/api/push/subscribe',
          {
            method: 'POST',
            headers,
            body: JSON.stringify(sub)
          }
        );

        if (!result.ok) {
          throw new Error(
            (await result.json()).error ||
            'Falha ao registrar.'
          );
        }

        setPushStatus('Ativadas neste aparelho');
        setToast('Notificações ativadas!');
      } else if (sub) {
        const result = await fetch(
          '/api/push/' +
            (mode === 'test' ? 'test' : 'subscribe'),
          {
            method: mode === 'test' ? 'POST' : 'DELETE',
            headers,
            body: JSON.stringify({
              endpoint: sub.endpoint
            })
          }
        );

        if (!result.ok) {
          throw new Error(
            (await result.json()).error || 'Falha.'
          );
        }

        if (mode === 'disable') {
          await sub.unsubscribe();

          setPushStatus('Não ativadas');
          setToast('Notificações desativadas');
        } else {
          setToast('Notificação de teste enviada');
        }
      } else {
        throw new Error(
          'Ative as notificações primeiro.'
        );
      }
    } catch (e) {
      setToast(
        e instanceof Error
          ? e.message
          : 'Falha nas notificações.'
      );
    }
  };

  const exportData = () => {
    if (!state) return;

    const a = document.createElement('a');

    const url = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            isContributor ? state : personalOnly(state),
            null,
            2
          )
        ],
        { type: 'application/json' }
      )
    );

    a.href = url;
    a.download = 'agenda-kaio-backup-' + clock + '.json';

    a.click();

    setTimeout(() => URL.revokeObjectURL(url), 1000);

    setToast('Backup exportado');
  };

  const importData = async (file?: File) => {
    if (!file || isContributor) return;

    try {
      const data = cleanState(
        JSON.parse(await file.text())
      );

      if (!data) throw new Error();

      const base = personalOnly(data);

      if (!base.groups.length) throw new Error();

      if (
        confirm(
          'Substituir apenas sua agenda particular pelo backup? As colaborações serão preservadas.'
        )
      ) {
        editGeneration.current++;

        setState(
          supabase
            ? mergeShared(
                base,
                [...sharedSnapshot.current.values()],
                true
              )
            : base
        );

        setToast('Backup restaurado');
      }
    } catch {
      setToast('Arquivo de backup inválido');
    }
  };

  const saveGroup = (g: Group) => {
    if (
      !canManageGroups ||
      g.id === SHARED_GROUP.id
    ) return;

    update(s => ({
      ...s,
      groups: s.groups.some(x => x.id === g.id)
        ? s.groups.map(x => x.id === g.id ? g : x)
        : [...s.groups, g]
    }));

    setGroupEditor(null);
    setToast('Grupo salvo');
  };

  const deleteGroup = (id: string) => {
    if (
      !canManageGroups ||
      id === SHARED_GROUP.id
    ) return;

    if (
      groups.filter(g => g.id !== SHARED_GROUP.id)
        .length < 2
    ) {
      setToast('Mantenha pelo menos um grupo.');
      return;
    }

    if (
      !confirm(
        'Excluir grupo e mover seus compromissos para outro grupo?'
      )
    ) return;

    update(s => {
      const remaining = s.groups.filter(
        g => g.id !== id
      );

      return {
        ...s,
        groups: remaining,
        tasks: s.tasks.map(t =>
          t.groupId === id
            ? {
                ...t,
                groupId: remaining.find(
                  g => g.id !== SHARED_GROUP.id
                )!.id
              }
            : t
        )
      };
    });

    setGroupEditor(null);

    if (filter === id) setFilter('all');
  };

  if (!authReady) {
    return (
      <div className="loading">
        <span className="brand-symbol">
          <Check size={25} />
        </span>
        <p>Carregando sua agenda…</p>
      </div>
    );
  }

  if (supabase && !session) {
    return <Auth />;
  }

  if (accessRevoked) {
    return (
      <div className="loading">
        <span className="brand-symbol">
          <Check size={25} />
        </span>

        <p>Seu acesso de colaborador foi suspenso.</p>

        <button
          className="secondary"
          onClick={() => supabase?.auth.signOut()}
        >
          Sair da conta
        </button>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="loading">
        <span className="brand-symbol">
          <Check size={25} />
        </span>

        <p>
          {sync === 'Falha ao carregar'
            ? 'Não foi possível carregar sua agenda.'
            : 'Carregando sua agenda…'}
        </p>

        <button
          className="secondary"
          onClick={() => location.reload()}
        >
          Recarregar
        </button>
      </div>
    );
  }

  const todayRows = occurrencesOn(state, clock);

  const selectedRows = occurrencesOn(state, selected)
    .filter(o => matches(o.task));

  const pending = state.tasks.filter(
    t => !t.date &&
      !state.completed.includes(pendingKey(t.id))
  );

  const pendingDone = state.tasks.filter(
    t => !t.date &&
      state.completed.includes(pendingKey(t.id))
  );

  const searchResults = query.trim()
    ? state.tasks.filter(t => matches(t))
    : [];

  const week = Array.from(
    { length: 7 },
    (_, i) => addDays(weekStart(selected), i)
  );

  const month = Array.from(
    { length: 42 },
    (_, i) =>
      addDays(
        weekStart(monthStart(selected)),
        i
      )
  );

  const navItems = [
    {
      id: 'home' as Page,
      label: 'Início',
      icon: House
    },
    {
      id: 'calendar' as Page,
      label: 'Agenda',
      icon: CalendarDays
    },
    {
      id: 'pending' as Page,
      label: 'Demandas',
      icon: ClipboardList
    },
    {
      id: 'settings' as Page,
      label: 'Configurações',
      icon: Settings
    }
  ];

  const title =
    page === 'home'
      ? 'Minha rotina'
      : page === 'calendar'
        ? 'Agenda'
        : page === 'pending'
          ? 'Demandas pendentes'
          : 'Configurações';

  const move = (n: number) =>
    setSelected(d =>
      view === 'month'
        ? addMonths(d, n)
        : addDays(d, n * (view === 'week' ? 7 : 1))
    );

  const row = (
    task: Task,
    key: string,
    occ?: Occurrence
  ) => (
    <TaskRow
      key={key + (occ?.date || '')}
      task={task}
      group={groupOf(task.groupId)}
      done={state.completed.includes(key)}
      onToggle={() => toggle(key)}
      onEdit={() => openEdit(task, occ)}
      occurrence={occ}
      authorName={
        !isContributor && isSharedId(task.id)
          ? members.find(
              m =>
                m.member_id ===
                sharedAuthors.current.get(task.id)
            )?.display_name || 'Colaborador'
          : undefined
      }
    />
  );

  const pendingRows = (list: Task[]) =>
    list.map(t => row(t, pendingKey(t.id)));

  const datePanel = (
    date: string,
    rows: Occurrence[]
  ) => (
    <section className="panel schedule-panel">
      <div className="panel-head">
        <div>
          <h2>
            {capitalize(
              formatDate(date, {
                weekday: 'long',
                day: 'numeric',
                month: 'long'
              })
            )}
          </h2>

          <p>
            {rows.length}{' '}
            {rows.length === 1
              ? 'compromisso'
              : 'compromissos'}
          </p>
        </div>

        <button
          className="icon-button"
          title="Adicionar compromisso"
          onClick={() => openNew(date)}
        >
          <Plus size={20} />
        </button>
      </div>

      <CalendarDayDetails date={date} />

      {rows.length ? (
        <div className="task-list">
          {rows.map(o => row(o.task, o.key, o))}
        </div>
      ) : (
        <Empty
          icon={CalendarDays}
          title="Dia livre"
          text="Adicione um compromisso quando precisar."
        />
      )}
    </section>
  );

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a
          className="brand"
          onClick={() => navigate('home')}
        >
          <span className="brand-symbol">
            <Check size={24} strokeWidth={3} />
          </span>

          <span>
            Agenda
            <span className="brand-sub">Kaio</span>
          </span>
        </a>

        <div className="sidebar-label">
          {isContributor
            ? 'ACESSO DE COLABORADOR'
            : 'ESPAÇO PESSOAL'}
        </div>

        <nav>
          {navItems.map(n => (
            <button
              className={
                'nav-link ' +
                (page === n.id ? 'active' : '')
              }
              key={n.id}
              onClick={() => navigate(n.id)}
            >
              <n.icon size={19} />

              <span>{n.label}</span>

              {n.id === 'pending' &&
                pending.length > 0 && (
                  <small>{pending.length}</small>
                )}
            </button>
          ))}
        </nav>

        <div className="side-divider" />

        <div className="side-heading">
          <span>MEUS GRUPOS</span>

          {canManageGroups && (
            <button
              title="Novo grupo"
              onClick={() =>
                setGroupEditor({
                  id: uid(),
                  name: '',
                  color: COLORS[0]
                })
              }
            >
              <Plus size={16} />
            </button>
          )}
        </div>

        <div className="side-groups">
          {groups.map(g => (
            <button
              key={g.id}
              className={
                filter === g.id &&
                page === 'calendar'
                  ? 'selected-group'
                  : ''
              }
              onClick={() => {
                setPage('calendar');
                setFilter(g.id);
                setQuery('');
              }}
            >
              <i style={{ background: g.color }} />
              {g.name}
            </button>
          ))}
        </div>

        <div className="side-bottom">
          <div className="sync-line">
            {supabase
              ? <Cloud size={17} />
              : <CloudOff size={17} />}

            <span>{sync}</span>
          </div>

          <div className="side-profile">
            <span className="avatar">
              {membership
                ? membership.display_name
                    .charAt(0)
                    .toUpperCase()
                : 'K'}
            </span>

            <div>
              <b>
                {membership
                  ? membership.display_name
                  : 'Minha agenda'}
              </b>

              <small>
                {session?.user.email || 'Modo pessoal'}
              </small>
            </div>

            <button
              className="plain-icon"
              title="Configurações"
              onClick={() => navigate('settings')}
            >
              <Settings size={18} />
            </button>
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="mobile-brand">
            <span className="brand-symbol">
              <Check size={19} strokeWidth={3} />
            </span>

            Agenda<span>Kaio</span>
          </div>

          <div className="breadcrumb">
            <span>Meu espaço</span>
            <ChevronRight size={14} />
            <b>{title}</b>
          </div>

          <div className="top-actions">
            <button
              className="icon-button"
              title="Pesquisar"
              onClick={() => {
                setSearchOpen(x => !x);

                if (page === 'settings') {
                  setPage('calendar');
                }
              }}
            >
              <Search size={20} />
            </button>

            <button
              className="icon-button"
              title="Notificações"
              onClick={() => navigate('settings')}
            >
              <Bell size={20} />
            </button>

            <button
              className="primary desktop-add"
              onClick={() => openNew(selected)}
            >
              <Plus size={19} />
              Novo compromisso
            </button>
          </div>
        </header>

        {searchOpen && (
          <form
            className="search-bar"
            onSubmit={e => e.preventDefault()}
          >
            <Search size={18} />

            <input
              autoFocus
              placeholder="Buscar título, grupo ou anotação"
              value={query}
              onChange={e => {
                setQuery(e.target.value);

                if (page === 'home') {
                  setPage('calendar');
                }
              }}
            />

            <button
              type="button"
              title="Fechar pesquisa"
              onClick={() => {
                setQuery('');
                setSearchOpen(false);
              }}
            >
              <X size={19} />
            </button>
          </form>
        )}

        <div className="content">
          {query.trim() ? (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h2>
                    Resultados da pesquisa{' '}
                    <span className="count">
                      {searchResults.length}
                    </span>
                  </h2>

                  <p>
                    Compromissos e demandas de todas as datas.
                  </p>
                </div>

                <button
                  className="icon-button"
                  title="Limpar pesquisa"
                  onClick={() => setQuery('')}
                >
                  <X size={18} />
                </button>
              </div>

              {searchResults.length ? (
                <div className="task-list">
                  {searchResults.map(t => (
                    <div
                      className="task-row"
                      key={t.id}
                    >
                      <button
                        className="task-main"
                        onClick={() => openEdit(t)}
                      >
                        <strong>{t.title}</strong>

                        <span className="task-meta">
                          <Chip group={groupOf(t.groupId)} />

                          <span>
                            {t.date
                              ? formatDate(t.date, {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric'
                                })
                              : 'Sem data'}
                          </span>

                          {t.repeat !== 'none' && (
                            <span>
                              {REPEATS[t.repeat]}
                            </span>
                          )}
                        </span>
                      </button>

                      <button
                        className="plain-icon"
                        title="Editar"
                        onClick={() => openEdit(t)}
                      >
                        <Ellipsis size={20} />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty title="Nenhum resultado" />
              )}
            </section>
          ) : (
            <>
              {page === 'home' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">
                        {capitalize(
                          formatDate(clock, {
                            weekday: 'long',
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric'
                          })
                        )}
                      </p>

                      <h1>
                        {membership
                          ? `Olá, ${membership.display_name}`
                          : 'Minha rotina'}
                        <span className="accent-dot">.</span>
                      </h1>

                      <p>
                        {isContributor
                          ? 'Adicione compromissos na agenda de Kaio. Você vê apenas os seus.'
                          : 'Organize seus compromissos e demandas.'}
                      </p>
                    </div>

                    <button
                      className="secondary date-button"
                      onClick={() => {
                        setSelected(clock);
                        setPage('calendar');
                        setView('day');
                      }}
                    >
                      <CalendarDays size={18} />
                      Ver agenda
                      <ArrowRight size={16} />
                    </button>
                  </div>

                  <div className="dashboard-grid">
                    <div className="dashboard-main">
                      <section className="panel">
                        <div className="panel-head">
                          <div>
                            <h2>Agenda do dia</h2>

                            <p>
                              {capitalize(
                                formatDate(selected, {
                                  weekday: 'long',
                                  day: 'numeric',
                                  month: 'long'
                                })
                              )}
                            </p>
                          </div>

                          <div className="inline-actions">
                            <button
                              className="icon-button"
                              title="Dia anterior"
                              onClick={() =>
                                setSelected(
                                  d => addDays(d, -1)
                                )
                              }
                            >
                              <ChevronLeft size={18} />
                            </button>

                            <button
                              className="icon-button"
                              title="Dia seguinte"
                              onClick={() =>
                                setSelected(
                                  d => addDays(d, 1)
                                )
                              }
                            >
                              <ChevronRight size={18} />
                            </button>
                          </div>
                        </div>

                        <div className="week-strip">
                          {week.map(d => (
                            <button
                              key={d}
                              onClick={() => setSelected(d)}
                              className={
                                'day-button ' +
                                (selected === d
                                  ? 'current'
                                  : '') +
                                (d === clock
                                  ? ' today'
                                  : '')
                              }
                            >
                              <small>
                                {WEEK[
                                  (weekday(d) + 6) % 7
                                ]}
                              </small>

                              <CalendarDayNumber
                                date={d}
                                active={d === clock}
                              />

                              <CalendarDateLabels
                                date={d}
                                compact
                              />

                              <span className="day-dots">
                                {occurrencesOn(state, d)
                                  .slice(0, 3)
                                  .map((o, i) => (
                                    <i
                                      key={i}
                                      style={{
                                        background:
                                          groupOf(
                                            o.task.groupId
                                          )?.color ||
                                          '#68778E'
                                      }}
                                    />
                                  ))}
                              </span>
                            </button>
                          ))}
                        </div>

                        <CalendarDayDetails
                          date={selected}
                        />

                        {selectedRows.length ? (
                          <div className="task-list">
                            {selectedRows.map(o =>
                              row(o.task, o.key, o)
                            )}
                          </div>
                        ) : (
                          <Empty
                            icon={CalendarDays}
                            title="Nenhum compromisso neste dia"
                            text="Seu tempo está livre."
                            action={
                              <button
                                className="secondary"
                                onClick={() =>
                                  openNew(selected)
                                }
                              >
                                <Plus size={16} />
                                Adicionar
                              </button>
                            }
                          />
                        )}
                      </section>

                      <section className="panel">
                        <div className="panel-head">
                          <div>
                            <h2>
                              Demandas pendentes{' '}
                              <span className="count">
                                {pending.length}
                              </span>
                            </h2>

                            <p>
                              O que você precisa resolver,
                              mas ainda não tem data.
                            </p>
                          </div>

                          <button
                            className="icon-button"
                            title="Nova demanda"
                            onClick={() => openNew(null)}
                          >
                            <Plus size={20} />
                          </button>
                        </div>

                        {pending.length ? (
                          <div className="task-list">
                            {pendingRows(
                              pending.slice(0, 5)
                            )}
                          </div>
                        ) : (
                          <Empty
                            title="Nenhuma pendência"
                            text="Sua lista está em dia."
                          />
                        )}

                        <div className="panel-footer">
                          <button
                            className="text-button"
                            onClick={() =>
                              navigate('pending')
                            }
                          >
                            Ver todas as demandas
                            <ArrowRight size={15} />
                          </button>

                          <button
                            className="secondary"
                            onClick={() => openNew(null)}
                          >
                            <Plus size={16} />
                            Nova demanda
                          </button>
                        </div>
                      </section>
                    </div>

                    <div className="dashboard-side">
                      <section className="panel">
                        <div className="panel-head">
                          <div>
                            <h2>Meus grupos</h2>
                            <p>
                              Organize sua rotina por área.
                            </p>
                          </div>

                          {canManageGroups && (
                            <button
                              className="icon-button"
                              title="Novo grupo"
                              onClick={() =>
                                setGroupEditor({
                                  id: uid(),
                                  name: '',
                                  color: COLORS[0]
                                })
                              }
                            >
                              <Plus size={18} />
                            </button>
                          )}
                        </div>

                        <div className="group-list">
                          {groups.map(g => (
                            <button
                              key={g.id}
                              onClick={() => {
                                setFilter(g.id);
                                setPage('calendar');
                              }}
                            >
                              <i
                                style={{
                                  background: g.color
                                }}
                              />

                              <span>{g.name}</span>

                              <b>
                                {todayRows.filter(
                                  o =>
                                    o.task.groupId === g.id
                                ).length}
                              </b>
                            </button>
                          ))}
                        </div>
                      </section>
                    </div>
                  </div>
                </>
              )}

              {page === 'calendar' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">
                        Planejamento
                      </p>

                      <h1>
                        Minha agenda
                        <span className="accent-dot">.</span>
                      </h1>

                      <p>
                        Todos os seus compromissos em um
                        só lugar.
                      </p>
                    </div>

                    <button
                      className="primary"
                      onClick={() => openNew(selected)}
                    >
                      <Plus size={19} />
                      Novo compromisso
                    </button>
                  </div>

                  <div className="calendar-toolbar">
                    <div className="calendar-nav">
                      <button
                        className="icon-button"
                        title="Período anterior"
                        onClick={() => move(-1)}
                      >
                        <ChevronLeft size={19} />
                      </button>

                      <button
                        className="icon-button"
                        title="Próximo período"
                        onClick={() => move(1)}
                      >
                        <ChevronRight size={19} />
                      </button>

                      <button
                        className="secondary"
                        onClick={() => setSelected(clock)}
                      >
                        Hoje
                      </button>

                      <input
                        className="date-input"
                        aria-label="Ir para data"
                        type="date"
                        value={selected}
                        onChange={e => {
                          if (validDay(e.target.value)) {
                            setSelected(e.target.value);
                          }
                        }}
                      />
                    </div>

                    <div className="segmented">
                      {(
                        [
                          ['day', 'Dia'],
                          ['week', 'Semana'],
                          ['month', 'Mês']
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          className={
                            view === id ? 'chosen' : ''
                          }
                          onClick={() => setView(id)}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="filters">
                    <button
                      className={
                        filter === 'all'
                          ? 'selected'
                          : ''
                      }
                      onClick={() => setFilter('all')}
                    >
                      Todos
                    </button>

                    {groups.map(g => (
                      <button
                        key={g.id}
                        className={
                          filter === g.id
                            ? 'selected'
                            : ''
                        }
                        onClick={() => setFilter(g.id)}
                      >
                        <i
                          style={{
                            background: g.color
                          }}
                        />

                        {g.name}
                      </button>
                    ))}
                  </div>

                  <div className="calendar-date-legend">
                    <span>
                      <i className="legend-holiday" />
                      Feriado
                    </span>

                    <span>
                      <i className="legend-optional" />
                      Ponto facultativo federal
                    </span>

                    <span>
                      <i className="legend-commemorative" />
                      Comemorativa
                    </span>
                  </div>

                  {view === 'day' &&
                    datePanel(selected, selectedRows)}

                  {view === 'week' && (
                    <>
                      <div className="section-heading">
                        <h2>
                          {formatDate(week[0])}
                          {' – '}
                          {formatDate(week[6], {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric'
                          })}
                        </h2>
                      </div>

                      <div className="week-grid">
                        {week.map(d => (
                          <div
                            key={d}
                            className={
                              'week-column ' +
                              (d === selected
                                ? 'selected-day'
                                : '')
                            }
                          >
                            <button
                              className="week-column-head"
                              onClick={() =>
                                setSelected(d)
                              }
                            >
                              <span>
                                {WEEK[
                                  (weekday(d) + 6) % 7
                                ]}
                              </span>

                              <CalendarDayNumber
                                date={d}
                                active={d === clock}
                              />

                              <CalendarDateLabels
                                date={d}
                                compact
                              />
                            </button>

                            <div className="week-items">
                              {occurrencesOn(state, d)
                                .filter(o => matches(o.task))
                                .map(o => (
                                  <button
                                    key={o.key}
                                    className={
                                      'mini-event ' +
                                      (state.completed.includes(
                                        o.key
                                      )
                                        ? 'mini-done'
                                        : '')
                                    }
                                    style={{
                                      borderLeftColor:
                                        groupOf(
                                          o.task.groupId
                                        )?.color,
                                      background:
                                        (
                                          groupOf(
                                            o.task.groupId
                                          )?.color ||
                                          '#68778E'
                                        ) + '14'
                                    }}
                                    onClick={() =>
                                      openEdit(o.task, o)
                                    }
                                  >
                                    <small>
                                      {o.task.time ||
                                        'Dia inteiro'}
                                    </small>

                                    <b>{o.task.title}</b>
                                  </button>
                                ))}
                            </div>

                            <button
                              className="week-add"
                              title="Adicionar"
                              onClick={() => openNew(d)}
                            >
                              <Plus size={17} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {datePanel(selected, selectedRows)}
                    </>
                  )}

                  {view === 'month' && (
                    <>
                      <div className="section-heading">
                        <h2>
                          {capitalize(
                            formatDate(selected, {
                              month: 'long',
                              year: 'numeric'
                            })
                          )}
                        </h2>
                      </div>

                      <div className="month-grid">
                        {WEEK.map(d => (
                          <div
                            className="month-heading"
                            key={d}
                          >
                            {d}
                          </div>
                        ))}

                        {month.map(d => {
                          const items =
                            occurrencesOn(state, d)
                              .filter(o => matches(o.task));

                          return (
                            <button
                              key={d}
                              className={
                                'month-cell ' +
                                (
                                  d.slice(0, 7) !==
                                  selected.slice(0, 7)
                                    ? 'muted-month '
                                    : ''
                                ) +
                                (d === selected
                                  ? 'selected-day'
                                  : '')
                              }
                              onClick={() => setSelected(d)}
                            >
                              <CalendarDayNumber
                                date={d}
                                active={d === clock}
                              />

                              <CalendarDateLabels
                                date={d}
                                compact
                              />

                              <div className="month-events">
                                {items.slice(0, 3).map(o => (
                                  <div
                                    className="month-event"
                                    key={o.key}
                                    style={{
                                      background:
                                        (
                                          groupOf(
                                            o.task.groupId
                                          )?.color ||
                                          '#68778E'
                                        ) + '18',
                                      color:
                                        groupOf(
                                          o.task.groupId
                                        )?.color ||
                                        '#68778E'
                                    }}
                                  >
                                    <i
                                      style={{
                                        background:
                                          groupOf(
                                            o.task.groupId
                                          )?.color
                                      }}
                                    />

                                    <span>
                                      {o.task.title}
                                    </span>
                                  </div>
                                ))}

                                {items.length > 3 && (
                                  <small>
                                    +{items.length - 3}
                                  </small>
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {datePanel(selected, selectedRows)}
                    </>
                  )}
                </>
              )}

              {page === 'pending' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">
                        CAIXA DE ENTRADA
                      </p>

                      <h1>
                        Demandas pendentes
                        <span className="accent-dot">.</span>
                      </h1>

                      <p>
                        Guarde ideias e tarefas sem
                        precisar escolher uma data agora.
                      </p>
                    </div>

                    <button
                      className="primary"
                      onClick={() => openNew(null)}
                    >
                      <Plus size={19} />
                      Nova demanda
                    </button>
                  </div>

                  <div className="filters">
                    <button
                      className={
                        filter === 'all'
                          ? 'selected'
                          : ''
                      }
                      onClick={() => setFilter('all')}
                    >
                      Todos
                    </button>

                    {groups.map(g => (
                      <button
                        key={g.id}
                        className={
                          filter === g.id
                            ? 'selected'
                            : ''
                        }
                        onClick={() => setFilter(g.id)}
                      >
                        <i
                          style={{
                            background: g.color
                          }}
                        />

                        {g.name}
                      </button>
                    ))}
                  </div>

                  <section className="panel">
                    <div className="panel-head">
                      <div>
                        <h2>
                          Para fazer{' '}
                          <span className="count">
                            {pending.filter(matches).length}
                          </span>
                        </h2>

                        <p>
                          Toque em uma tarefa para editar
                          ou definir uma data.
                        </p>
                      </div>
                    </div>

                    {pending.filter(matches).length ? (
                      <div className="task-list">
                        {pendingRows(
                          pending.filter(matches)
                        )}
                      </div>
                    ) : (
                      <Empty
                        title="Tudo em dia"
                        text="Adicione uma nova demanda para começar."
                      />
                    )}
                  </section>

                  <section className="panel">
                    <button
                      className="panel-head completed-head"
                      onClick={() =>
                        setShowDone(s => !s)
                      }
                    >
                      <div>
                        <h2>
                          Concluídas{' '}
                          <span className="count">
                            {
                              pendingDone.filter(matches)
                                .length
                            }
                          </span>
                        </h2>
                      </div>

                      <ChevronDown
                        className={showDone ? 'rotate' : ''}
                        size={19}
                      />
                    </button>

                    {showDone && (
                      <div className="task-list">
                        {pendingDone.filter(matches).length
                          ? pendingRows(
                              pendingDone.filter(matches)
                            )
                          : <Empty title="Nenhuma demanda concluída" />}
                      </div>
                    )}
                  </section>
                </>
              )}

              {page === 'settings' && (
                <>
                  <div className="page-title">
                    <div>
                      <p className="eyebrow">
                        PREFERÊNCIAS
                      </p>

                      <h1>
                        Configurações
                        <span className="accent-dot">.</span>
                      </h1>

                      <p>
                        Deixe a agenda do seu jeito.
                      </p>
                    </div>
                  </div>

                  {!isContributor && (
                    <section className="panel settings-panel">
                      <h2>
                        <Bell size={20} />
                        Notificações no celular
                      </h2>

                      <p>
                        {pushStatus}. Receba lembretes
                        mesmo com o aplicativo fechado,
                        após configurar o servidor.
                      </p>

                      <div className="setting-actions">
                        <button
                          className="primary"
                          onClick={() => notify('enable')}
                        >
                          <Bell size={17} />
                          Ativar neste aparelho
                        </button>

                        <button
                          className="secondary"
                          onClick={() => notify('test')}
                        >
                          Enviar teste
                        </button>

                        <button
                          className="secondary"
                          onClick={() => notify('disable')}
                        >
                          Desativar
                        </button>
                      </div>

                      {!supabase && (
                        <p className="warning">
                          As notificações precisam do
                          Supabase, VAPID e agendador
                          de envio.
                        </p>
                      )}
                    </section>
                  )}

                  <section className="panel settings-panel">
                    <h2>
                      <Sun size={20} />
                      Aparência
                    </h2>

                    <div className="setting-actions">
                      <button
                        className={
                          'secondary ' +
                          (state.theme === 'light'
                            ? 'active-option'
                            : '')
                        }
                        onClick={() =>
                          update(s => ({
                            ...s,
                            theme: 'light'
                          }))
                        }
                      >
                        <Sun size={18} />
                        Claro
                      </button>

                      <button
                        className={
                          'secondary ' +
                          (state.theme === 'dark'
                            ? 'active-option'
                            : '')
                        }
                        onClick={() =>
                          update(s => ({
                            ...s,
                            theme: 'dark'
                          }))
                        }
                      >
                        <Moon size={18} />
                        Escuro
                      </button>
                    </div>
                  </section>

                  {canManageGroups && (
                    <section className="panel settings-panel">
                      <h2>
                        <LayoutGrid size={20} />
                        Grupos
                      </h2>

                      <div className="group-list">
                        {groups
                          .filter(
                            g => g.id !== SHARED_GROUP.id
                          )
                          .map(g => (
                            <button
                              key={g.id}
                              onClick={() =>
                                setGroupEditor(g)
                              }
                            >
                              <i
                                style={{
                                  background: g.color
                                }}
                              />

                              <span>{g.name}</span>

                              <Ellipsis size={19} />
                            </button>
                          ))}
                      </div>

                      <button
                        className="secondary"
                        onClick={() =>
                          setGroupEditor({
                            id: uid(),
                            name: '',
                            color: COLORS[0]
                          })
                        }
                      >
                        <Plus size={17} />
                        Novo grupo
                      </button>
                    </section>
                  )}

                  <section className="panel settings-panel">
                    <h2>
                      <Download size={20} />
                      Dados e backup
                    </h2>

                    <p>
                      {sync}. Exporte seus dados.
                    </p>

                    <div className="setting-actions">
                      <button
                        className="secondary"
                        onClick={exportData}
                      >
                        <Download size={17} />
                        Exportar backup
                      </button>

                      {!isContributor && (
                        <button
                          className="secondary"
                          onClick={() =>
                            importRef.current?.click()
                          }
                        >
                          Importar backup
                        </button>
                      )}

                      <input
                        hidden
                        type="file"
                        accept="application/json,.json"
                        ref={importRef}
                        onChange={e => {
                          void importData(
                            e.target.files?.[0]
                          );

                          e.target.value = '';
                        }}
                      />
                    </div>
                  </section>

                  <section className="panel settings-panel">
                    <h2>
                      <ArrowDownToLine size={20} />
                      Instalar no celular
                    </h2>

                    <p>
                      No Android, use a opção Instalar
                      aplicativo do navegador. No iPhone,
                      abra no Safari, toque em Compartilhar
                      e escolha Adicionar à Tela de Início.
                    </p>

                    {installPrompt && (
                      <button
                        className="primary"
                        onClick={async () => {
                          await installPrompt.prompt();
                          setInstallPrompt(null);
                        }}
                      >
                        Instalar agora
                      </button>
                    )}
                  </section>

                  {session && (
                    <section className="panel settings-panel">
                      <h2>
                        {isContributor
                          ? 'Meu acesso'
                          : 'Colaboradores'}
                      </h2>

                      {isContributor ? (
                        <p>
                          Você pode adicionar, editar e
                          concluir somente os compromissos
                          que criou para Kaio.
                        </p>
                      ) : (
                        <>
                          <p>
                            As colaborações aparecem na
                            sua agenda em um grupo separado.
                            Os colaboradores não têm acesso
                            aos seus compromissos particulares.
                          </p>

                          {members.length ? (
                            <div className="group-list">
                              {members.map(m => (
                                <div
                                  className="task-row"
                                  key={m.member_id}
                                >
                                  <div className="task-main">
                                    <strong>
                                      {m.display_name}
                                    </strong>

                                    <span className="task-meta">
                                      {m.active
                                        ? 'Ativo'
                                        : 'Acesso suspenso'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p>
                              Nenhum colaborador cadastrado.
                            </p>
                          )}
                        </>
                      )}
                    </section>
                  )}

                  {session && (
                    <section className="panel settings-panel">
                      <h2>Minha conta</h2>

                      <p>{session.user.email}</p>

                      <button
                        className="secondary"
                        onClick={async () => {
                          await saveChain.current;

                          await supabase?.auth.signOut();
                        }}
                      >
                        <LogOut size={17} />
                        Sair da conta
                      </button>
                    </section>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </main>

      <button
        className="floating-add"
        aria-label="Adicionar compromisso"
        onClick={() =>
          openNew(
            page === 'pending'
              ? null
              : selected
          )
        }
      >
        <Plus size={27} />
      </button>

      <nav className="mobile-nav">
        {navItems.map(n => (
          <button
            key={n.id}
            className={page === n.id ? 'active' : ''}
            onClick={() => navigate(n.id)}
          >
            <n.icon size={21} />

            <span>
              {n.id === 'settings'
                ? 'Ajustes'
                : n.label}
            </span>
          </button>
        ))}
      </nav>

      {editor && (
        <TaskEditor
          task={editor}
          groups={
            isSharedId(editor.id)
              ? [SHARED_GROUP]
              : groups.filter(
                  g => g.id !== SHARED_GROUP.id
                )
          }
          occurrence={editingOccurrence}
          onClose={() => {
            setEditor(null);
            setEditingOccurrence(null);
          }}
          onSave={saveTask}
          onDelete={
            state.tasks.some(t => t.id === editor.id)
              ? () => removeTask(editor.id)
              : undefined
          }
          onSkip={skipOccurrence}
          onReschedule={rescheduleOccurrence}
        />
      )}

      {groupEditor && (
        <GroupEditor
          group={groupEditor}
          onClose={() => setGroupEditor(null)}
          onSave={saveGroup}
          onDelete={
            groups.some(g => g.id === groupEditor.id)
              ? () => deleteGroup(groupEditor.id)
              : undefined
          }
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>

          <button
            aria-label="Fechar"
            onClick={() => setToast('')}
          >
            <X size={17} />
          </button>
        </div>
      )}
    </div>
  );
}

function TaskRow({
  task,
  group,
  done,
  onToggle,
  onEdit,
  occurrence,
  authorName
}: {
  task: Task;
  group?: Group;
  done: boolean;
  onToggle: () => void;
  onEdit: () => void;
  occurrence?: Occurrence;
  authorName?: string;
}) {
  return (
    <div className={'task-row ' + (done ? 'done' : '')}>
      <button
        className={
          'task-check ' +
          (done ? 'checked' : '')
        }
        aria-label={
          done
            ? 'Marcar como pendente'
            : 'Marcar como concluído'
        }
        onClick={onToggle}
      >
        {done && <Check size={14} strokeWidth={3} />}
      </button>

      <button className="task-main" onClick={onEdit}>
        <strong>{task.title}</strong>

        <span className="task-meta">
          <Chip group={group} />

          {authorName && (
            <span>Adicionado por {authorName}</span>
          )}

          {task.date &&
            (
              task.time ? (
                <span>
                  <Clock3 size={13} />

                  {task.time}

                  {task.endTime
                    ? ' – ' + task.endTime
                    : ''}
                </span>
              ) : (
                <span>
                  {occurrence?.continuation
                    ? 'Continuação'
                    : 'Dia inteiro'}
                </span>
              )
            )}

          {task.priority === 'high' && (
            <span className="priority">
              Prioridade alta
            </span>
          )}

          {!!task.subtasks?.length && (
            <span>
              <ClipboardList size={13} />

              {task.subtasks.filter(x => x.done).length}
              /
              {task.subtasks.length}
            </span>
          )}

          {task.location && (
            <span>
              <MapPin size={13} />
              {task.location}
            </span>
          )}
        </span>
      </button>

      {!task.date && (
        <button
          title="Agendar demanda"
          aria-label="Agendar demanda"
          className="plain-icon"
          onClick={onEdit}
        >
          <CalendarPlus size={18} />
        </button>
      )}

      <button
        className="plain-icon"
        title="Editar"
        aria-label="Editar compromisso"
        onClick={onEdit}
      >
        <Ellipsis size={20} />
      </button>
    </div>
  );
}

function Modal({
  title,
  children,
  onClose
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  useEffect(() => {
    const before = document.body.style.overflow;

    document.body.style.overflow = 'hidden';

    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('keydown', esc);

    return () => {
      document.body.style.overflow = before;

      document.removeEventListener('keydown', esc);
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={e => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="modal-header">
          <h2>{title}</h2>

          <button
            className="icon-button"
            aria-label="Fechar"
            onClick={onClose}
          >
            <X size={19} />
          </button>
        </div>

        {children}
      </section>
    </div>
  );
}

function TaskEditor({
  task,
  groups,
  occurrence,
  onClose,
  onSave,
  onDelete,
  onSkip,
  onReschedule
}: {
  task: Task;
  groups: Group[];
  occurrence: Occurrence | null;
  onClose: () => void;
  onSave: (t: Task) => void;
  onDelete?: () => void;
  onSkip: () => void;
  onReschedule: (t: Task) => void;
}) {
  const [draft, setDraft] = useState(task);
  const [error, setError] = useState('');

  const [scope, setScope] =
    useState<'series' | 'single'>('series');

  const set = <K extends keyof Task>(
    key: K,
    value: Task[K]
  ) =>
    setDraft(d => ({
      ...d,
      [key]: value
    }));

  const isRecurring =
    !!occurrence && task.repeat !== 'none';

  const submit = (e: FormEvent) => {
    e.preventDefault();

    if (!draft.title.trim()) {
      setError('Digite um título.');
      return;
    }

    if (draft.date && !validDay(draft.date)) {
      setError('Data inválida.');
      return;
    }

    if (
      draft.date &&
      draft.endTime &&
      (!draft.time || draft.endTime <= draft.time)
    ) {
      setError(
        'O horário final deve ser depois do inicial.'
      );

      return;
    }

    if (
      draft.until &&
      draft.date &&
      draft.until < draft.date
    ) {
      setError(
        'O fim da recorrência não pode ser anterior ao início.'
      );

      return;
    }

    if (
      draft.repeat === 'weekly' &&
      draft.weekdays.length === 0
    ) {
      setError('Selecione os dias da semana.');
      return;
    }

    const result: Task = {
      ...draft,
      title: draft.title.trim(),
      subtasks: (draft.subtasks || []).filter(
        t => t.title.trim()
      ),
      ...(
        !draft.date
          ? {
              time: '',
              endTime: '',
              repeat: 'none' as const,
              durationDays: 1,
              until: null,
              reminder: null
            }
          : {}
      )
    };

    if (scope === 'single' && isRecurring) {
      if (!result.date) {
        setError(
          'Escolha uma data para esta ocorrência.'
        );

        return;
      }

      onReschedule(result);
    } else {
      onSave(result);
    }
  };

  return (
    <Modal
      title={
        onDelete
          ? 'Editar compromisso'
          : draft.date
            ? 'Novo compromisso'
            : 'Nova demanda'
      }
      onClose={onClose}
    >
      <form
        className="editor-form"
        onSubmit={submit}
      >
        {isRecurring && occurrence && (
          <div className="scope-setting">
            <span>Aplicar alterações a:</span>

            <div className="segmented">
              <button
                type="button"
                className={
                  scope === 'series' ? 'chosen' : ''
                }
                onClick={() => {
                  setScope('series');
                  setDraft(task);
                }}
              >
                Toda a série
              </button>

              <button
                type="button"
                className={
                  scope === 'single' ? 'chosen' : ''
                }
                onClick={() => {
                  setScope('single');

                  setDraft({
                    ...task,
                    date: occurrence.startDate,
                    repeat: 'none',
                    until: null
                  });
                }}
              >
                Somente este dia
              </button>
            </div>
          </div>
        )}

        <label>
          Título

          <input
            required
            autoFocus
            value={draft.title}
            onChange={e =>
              set('title', e.target.value)
            }
            placeholder="Ex.: Enviar documento"
          />
        </label>

        <div className="form-grid">
          <label>
            Grupo

            <select
              value={draft.groupId}
              onChange={e =>
                set('groupId', e.target.value)
              }
            >
              {groups.map(g => (
                <option
                  key={g.id}
                  value={g.id}
                >
                  {g.name}
                </option>
              ))}
            </select>
          </label>

          <label>
            Prioridade

            <select
              value={draft.priority}
              onChange={e =>
                set(
                  'priority',
                  e.target.value as Task['priority']
                )
              }
            >
              <option value="normal">Normal</option>
              <option value="high">Alta</option>
            </select>
          </label>
        </div>

        <label className="switch-label">
          <input
            type="checkbox"
            checked={!draft.date}
            onChange={e =>
              setDraft(d => ({
                ...d,
                date: e.target.checked
                  ? null
                  : today(),
                repeat: 'none',
                until: null
              }))
            }
          />

          Sem data definida (demanda pendente)
        </label>

        {draft.date && (
          <>
            <div className="form-grid">
              <label>
                Data

                <input
                  type="date"
                  required
                  value={draft.date}
                  onChange={e =>
                    set('date', e.target.value)
                  }
                />
              </label>

              <label>
                Duração (dias)

                <input
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={draft.durationDays}
                  onChange={e =>
                    set(
                      'durationDays',
                      Number(e.target.value)
                    )
                  }
                />
              </label>
            </div>

            <div className="form-grid">
              <label>
                Início

                <input
                  type="time"
                  value={draft.time}
                  onChange={e =>
                    set('time', e.target.value)
                  }
                />
              </label>

              <label>
                Fim

                <input
                  type="time"
                  value={draft.endTime}
                  onChange={e =>
                    set('endTime', e.target.value)
                  }
                />
              </label>
            </div>

            <p className="field-hint">
              Deixe o horário vazio para um compromisso
              de dia inteiro.
            </p>

            {scope !== 'single' && (
              <>
                <label>
                  Recorrência

                  <select
                    value={draft.repeat}
                    onChange={e =>
                      setDraft(d => ({
                        ...d,
                        repeat: e.target.value as Repeat,
                        weekdays: d.weekdays.length
                          ? d.weekdays
                          : [weekday(d.date!)]
                      }))
                    }
                  >
                    {Object.entries(REPEATS).map(
                      ([v, l]) => (
                        <option key={v} value={v}>
                          {l}
                        </option>
                      )
                    )}
                  </select>
                </label>

                {draft.repeat === 'weekly' && (
                  <div className="weekday-picker">
                    {dayOptions.map((d, i) => (
                      <button
                        type="button"
                        key={d}
                        className={
                          draft.weekdays.includes(d)
                            ? 'active-option'
                            : ''
                        }
                        onClick={() =>
                          setDraft(t => ({
                            ...t,
                            weekdays:
                              t.weekdays.includes(d)
                                ? t.weekdays.filter(
                                    x => x !== d
                                  )
                                : [...t.weekdays, d]
                          }))
                        }
                      >
                        {WEEK[i]}
                      </button>
                    ))}
                  </div>
                )}

                {draft.repeat !== 'none' && (
                  <label>
                    Repetir até (opcional)

                    <input
                      type="date"
                      value={draft.until || ''}
                      min={draft.date}
                      onChange={e =>
                        set(
                          'until',
                          e.target.value || null
                        )
                      }
                    />
                  </label>
                )}
              </>
            )}

            <label>
              Lembrete

              <select
                value={
                  draft.reminder === null
                    ? 'none'
                    : draft.reminder
                }
                onChange={e =>
                  set(
                    'reminder',
                    e.target.value === 'none'
                      ? null
                      : Number(e.target.value)
                  )
                }
              >
                <option value="none">
                  Sem lembrete
                </option>

                <option value="0">
                  No horário (dia inteiro às 08:00)
                </option>

                <option value="15">
                  15 minutos antes
                </option>

                <option value="30">
                  30 minutos antes
                </option>

                <option value="60">
                  1 hora antes
                </option>

                <option value="1440">
                  1 dia antes
                </option>
              </select>
            </label>
          </>
        )}

        <label>
          Local (opcional)

          <input
            value={draft.location}
            onChange={e =>
              set('location', e.target.value)
            }
            placeholder="Ex.: Escritório"
          />
        </label>

        <label>
          Subtarefas

          <span className="field-hint">
            Checklist do compromisso ou série
          </span>
        </label>

        <div className="subtasks">
          {(draft.subtasks || []).map(item => (
            <div
              key={item.id}
              className="subtask-row"
            >
              <input
                type="checkbox"
                aria-label="Concluir subtarefa"
                checked={item.done}
                onChange={e =>
                  setDraft(d => ({
                    ...d,
                    subtasks: (d.subtasks || []).map(
                      x =>
                        x.id === item.id
                          ? {
                              ...x,
                              done: e.target.checked
                            }
                          : x
                    )
                  }))
                }
              />

              <input
                value={item.title}
                placeholder="Digite a subtarefa"
                onChange={e =>
                  setDraft(d => ({
                    ...d,
                    subtasks: (d.subtasks || []).map(
                      x =>
                        x.id === item.id
                          ? {
                              ...x,
                              title: e.target.value
                            }
                          : x
                    )
                  }))
                }
              />

              <button
                type="button"
                className="plain-icon"
                aria-label="Excluir subtarefa"
                onClick={() =>
                  setDraft(d => ({
                    ...d,
                    subtasks: (d.subtasks || []).filter(
                      x => x.id !== item.id
                    )
                  }))
                }
              >
                <X size={17} />
              </button>
            </div>
          ))}

          <button
            className="secondary"
            type="button"
            onClick={() =>
              setDraft(d => ({
                ...d,
                subtasks: [
                  ...(d.subtasks || []),
                  {
                    id: uid(),
                    title: '',
                    done: false
                  }
                ]
              }))
            }
          >
            <Plus size={15} />
            Nova subtarefa
          </button>
        </div>

        <label>
          Anotações

          <textarea
            rows={3}
            value={draft.notes}
            onChange={e =>
              set('notes', e.target.value)
            }
            placeholder="Detalhes e informações importantes"
          />
        </label>

        {error && (
          <p className="warning" role="alert">
            {error}
          </p>
        )}

        <div className="form-actions">
          {onDelete && (
            <button
              type="button"
              className="danger-button"
              onClick={
                scope === 'single' && isRecurring
                  ? onSkip
                  : onDelete
              }
            >
              <Trash2 size={17} />

              Excluir{' '}
              {scope === 'single'
                ? 'ocorrência'
                : isRecurring
                  ? 'série'
                  : ''}
            </button>
          )}

          <button
            type="submit"
            className="primary"
          >
            <Check size={18} />
            Salvar
          </button>
        </div>
      </form>
    </Modal>
  );
}

function GroupEditor({
  group,
  onClose,
  onSave,
  onDelete
}: {
  group: Group;
  onClose: () => void;
  onSave: (g: Group) => void;
  onDelete?: () => void;
}) {
  const [draft, setDraft] = useState(group);

  return (
    <Modal
      title={onDelete ? 'Editar grupo' : 'Novo grupo'}
      onClose={onClose}
    >
      <form
        className="editor-form"
        onSubmit={e => {
          e.preventDefault();

          if (draft.name.trim()) {
            onSave({
              ...draft,
              name: draft.name.trim()
            });
          }
        }}
      >
        <label>
          Nome do grupo

          <input
            required
            autoFocus
            value={draft.name}
            onChange={e =>
              setDraft(g => ({
                ...g,
                name: e.target.value
              }))
            }
          />
        </label>

        <label>Cor</label>

        <div className="color-picker">
          {COLORS.map(c => (
            <button
              type="button"
              key={c}
              style={{ background: c }}
              aria-label={'Cor ' + c}
              onClick={() =>
                setDraft(g => ({
                  ...g,
                  color: c
                }))
              }
            >
              {draft.color === c && (
                <Check size={19} />
              )}
            </button>
          ))}

          <input
            type="color"
            aria-label="Cor personalizada"
            value={draft.color}
            onChange={e =>
              setDraft(g => ({
                ...g,
                color: e.target.value
              }))
            }
          />
        </div>

        <div className="form-actions">
          {onDelete && (
            <button
              className="danger-button"
              type="button"
              onClick={onDelete}
            >
              <Trash2 size={17} />
              Excluir
            </button>
          )}

          <button className="primary">
            <Check size={18} />
            Salvar grupo
          </button>
        </div>
      </form>
    </Modal>
  );
}

function Auth() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signup, setSignup] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();

    if (!supabase) return;

    setBusy(true);
    setMessage('');

    const result = signup
      ? await supabase.auth.signUp({
          email,
          password
        })
      : await supabase.auth.signInWithPassword({
          email,
          password
        });

    setBusy(false);

    setMessage(
      result.error
        ? result.error.message
        : signup && !result.data.session
          ? 'Confira seu e-mail para confirmar a conta.'
          : ''
    );
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <span className="brand-symbol">
          <Check size={25} strokeWidth={3} />
        </span>

        <h1>Agenda Kaio</h1>

        <p>
          Entre para organizar e sincronizar sua rotina.
        </p>

        <form
          className="editor-form"
          onSubmit={submit}
        >
          <label>
            E-mail

            <input
              type="email"
              required
              value={email}
              onChange={e =>
                setEmail(e.target.value)
              }
            />
          </label>

          <label>
            Senha

            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={e =>
                setPassword(e.target.value)
              }
            />
          </label>

          {message && (
            <p className="warning">{message}</p>
          )}

          <button
            disabled={busy}
            className="primary"
          >
            {busy
              ? 'Aguarde…'
              : signup
                ? 'Criar conta'
                : 'Entrar'}
          </button>

          <button
            type="button"
            className="text-button"
            onClick={() => {
              setSignup(x => !x);
              setMessage('');
            }}
          >
            {signup
              ? 'Já tenho conta'
              : 'Criar minha conta'}
          </button>
        </form>
      </div>
    </div>
  );
}