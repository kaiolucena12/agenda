import { NextRequest, NextResponse } from 'next/server';

import { admin, pushClient } from '@/lib/server';

import {
  addDays,
  dueAt,
  occurrencesOn,
  today,
  type PlannerState
} from '@/lib/model';

import {
  contributorState,
  mergeShared,
  normalizeSharedRow
} from '@/lib/collaboration';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;

  if (
    !secret ||
    req.headers.get('authorization') !==
      'Bearer ' + secret
  ) {
    return NextResponse.json(
      { error: 'Não autorizado' },
      { status: 401 }
    );
  }

  try {
    const db = admin();
    const push = pushClient();

    const now = Date.now();
    const day = today();

    // Buscar as agendas particulares

    const { data: states, error } = await db
      .from('planner_states')
      .select('user_id,state');

    if (error) throw error;

    const recipients: {
      user_id: string;
      state: PlannerState;
    }[] = [...(states || [])];

    // Buscar compromissos dos colaboradores.
    // As notificações são destinadas ao dono da agenda.

    for (let start = 0; ; start += 500) {
      const {
        data: shared,
        error: sharedError
      } = await db
        .from('planner_shared_tasks')
        .select(
          'id,owner_id,author_id,task,completed,skipped,revision'
        )
        .order('id')
        .range(start, start + 499);

      if (sharedError) throw sharedError;

      for (const raw of shared || []) {
        const row = normalizeSharedRow(raw);

        if (row) {
          recipients.push({
            user_id: row.owner_id,
            state: mergeShared(
              contributorState(),
              [row]
            )
          });
        }
      }

      if (!shared || shared.length < 500) {
        break;
      }
    }

    let sent = 0;
    let failed = 0;

    // Verificar os lembretes de cada usuário

    for (const row of recipients) {
      const state = row.state as PlannerState;

      if (!Array.isArray(state?.tasks)) {
        continue;
      }

      const {
        data: subs,
        error: subError
      } = await db
        .from('push_subscriptions')
        .select('endpoint,subscription')
        .eq('user_id', row.user_id);

      if (subError) {
        failed++;
        continue;
      }

      if (!subs?.length) {
        continue;
      }

      // Verificar compromissos e lembretes antecipados

      for (let offset = -1; offset <= 2; offset++) {
        const date = addDays(day, offset);

        for (const item of occurrencesOn(state, date)) {
          if (
            item.continuation ||
            state.completed.includes(item.key)
          ) {
            continue;
          }

          const due = dueAt(
            item.task,
            item.startDate
          );

          if (
            due === null ||
            due > now ||
            due < now - 20 * 60000
          ) {
            continue;
          }

          const delivery_key =
            item.key + '@' + due;

          for (const sub of subs) {
            // Impedir o envio duplicado de notificações

            const claim = await db
              .from('push_deliveries')
              .insert({
                user_id: row.user_id,
                endpoint: sub.endpoint,
                delivery_key
              });

            if (claim.error) {
              if (claim.error.code !== '23505') {
                failed++;
              }

              continue;
            }

            try {
              await push.sendNotification(
                sub.subscription,
                JSON.stringify({
                  title: item.task.title,

                  body: item.task.time
                    ? 'Compromisso às ' + item.task.time
                    : 'Compromisso de dia inteiro',

                  url: '/?date=' + item.startDate,

                  tag: item.key
                }),
                {
                  TTL: 1200
                }
              );

              sent++;
            } catch (e) {
              failed++;

              const code = (
                e as { statusCode?: number }
              ).statusCode;

              if (code === 404 || code === 410) {
                await db
                  .from('push_subscriptions')
                  .delete()
                  .eq('user_id', row.user_id)
                  .eq('endpoint', sub.endpoint);
              } else {
                await db
                  .from('push_deliveries')
                  .delete()
                  .eq('user_id', row.user_id)
                  .eq('endpoint', sub.endpoint)
                  .eq('delivery_key', delivery_key);
              }
            }
          }
        }
      }
    }

    return NextResponse.json({
      sent,
      failed
    });

  } catch {
    return NextResponse.json(
      {
        error:
          'Falha no disparo; verifique a configuração do servidor.'
      },
      {
        status: 500
      }
    );
  }
}