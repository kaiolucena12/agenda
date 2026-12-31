import type { SupabaseClient } from '@supabase/supabase-js';

import {
  normalizeSharedRow,
  sharedDiff,
  type Membership,
  type SharedRow
} from './collaboration';

import type { PlannerState } from './model';

export const SHARED_COLUMNS =
  'id,owner_id,author_id,task,completed,skipped,revision';


// IDENTIFICAR SE O USUÁRIO É COLABORADOR

export async function getMembership(
  client: SupabaseClient,
  userId: string
): Promise<Membership | null> {

  const { data, error } = await client
    .from('planner_members')
    .select('owner_id,member_id,display_name,active')
    .eq('member_id', userId)
    .maybeSingle();

  if (error) throw error;

  return data as Membership | null;
}


// LISTAR COLABORADORES DO ADMINISTRADOR

export async function getMembers(
  client: SupabaseClient,
  userId: string
): Promise<Membership[]> {

  const { data, error } = await client
    .from('planner_members')
    .select('owner_id,member_id,display_name,active')
    .eq('owner_id', userId)
    .order('display_name');

  if (error) throw error;

  return (data || []) as Membership[];
}


// CARREGAR COMPROMISSOS COMPARTILHADOS

export async function getSharedRows(
  client: SupabaseClient,
  ownerId: string
): Promise<SharedRow[]> {

  const all: SharedRow[] = [];

  for (let start = 0; ; start += 500) {

    const { data, error } = await client
      .from('planner_shared_tasks')
      .select(SHARED_COLUMNS)
      .eq('owner_id', ownerId)
      .order('id')
      .range(start, start + 499);

    if (error) throw error;

    for (const raw of data || []) {

      const row = normalizeSharedRow(raw);

      if (row) {
        all.push(row);
      }
    }

    if (!data || data.length < 500) {
      break;
    }
  }

  return all;
}


// SINCRONIZAR COMPROMISSOS COMPARTILHADOS

export async function syncShared(
  client: SupabaseClient,
  state: PlannerState,
  snapshot: Map<string, SharedRow>,
  authors: Map<string, string>,
  userId: string,
  member: Membership | null,
  isCurrent: () => boolean
): Promise<void> {

  const delta = sharedDiff(state, snapshot);

  const conflict = () =>
    new Error(
      'O compromisso foi atualizado em outro aparelho. Recarregue a página antes de continuar.'
    );

  const ensure = () => {

    if (!isCurrent()) {
      throw new Error('Sessão alterada.');
    }
  };

  const remember = (raw: unknown) => {

    const row = normalizeSharedRow(raw);

    if (!row) {
      throw new Error('Resposta inválida do banco.');
    }

    snapshot.set(row.id, row);

    authors.set(row.id, row.author_id);
  };


  // CRIAR NOVOS COMPROMISSOS

  for (const [id, content] of delta.inserts) {

    ensure();

    const author =
      member?.member_id || authors.get(id);

    if (!author) {
      throw new Error(
        'Não foi possível identificar o colaborador.'
      );
    }

    const { data, error } = await client
      .from('planner_shared_tasks')
      .insert({
        id,

        owner_id:
          member?.owner_id || userId,

        author_id: author,

        ...content
      })
      .select(SHARED_COLUMNS)
      .single();

    if (error) throw error;

    ensure();

    remember(data);
  }


  // ATUALIZAR COMPROMISSOS EXISTENTES

  for (const [id, content] of delta.updates) {

    ensure();

    const old = snapshot.get(id)!;

    const { data, error } = await client
      .from('planner_shared_tasks')
      .update(content)
      .eq('id', id)
      .eq('revision', old.revision)
      .select(SHARED_COLUMNS)
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      throw conflict();
    }

    ensure();

    remember(data);
  }


  // EXCLUIR COMPROMISSOS

  for (const old of delta.deletes) {

    ensure();

    const { data, error } = await client
      .from('planner_shared_tasks')
      .delete()
      .eq('id', old.id)
      .eq('revision', old.revision)
      .select('id')
      .maybeSingle();

    if (error) throw error;

    if (!data) {
      throw conflict();
    }

    ensure();

    snapshot.delete(old.id);

    authors.delete(old.id);
  }
}