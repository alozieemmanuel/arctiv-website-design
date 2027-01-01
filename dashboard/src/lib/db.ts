import { supabase, isDemo } from './supabase'
import { demoBackend } from './demo'
import type { Tables, TableName } from './types'

export interface Backend {
  list<K extends TableName>(table: K): Promise<Tables[K][]>
  get<K extends TableName>(table: K, id: string | number): Promise<Tables[K] | null>
  insert<K extends TableName>(table: K, row: Partial<Tables[K]>): Promise<Tables[K]>
  update<K extends TableName>(table: K, id: string | number, patch: Partial<Tables[K]>): Promise<Tables[K]>
  remove(table: TableName, id: string | number): Promise<void>
  rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T>
  invoke<T = unknown>(fn: string, body: Record<string, unknown>): Promise<T>
}

const ORDER: Partial<Record<TableName, string>> = {
  activity: 'created_at',
  payments: 'paid_at',
  visits: 'start_at',
  drying_logs: 'log_date',
  expenses: 'spent_on',
  job_photos: 'taken_at',
  client_updates: 'created_at',
  time_entries: 'clock_in',
  calls: 'started_at',
  price_items: 'name',
  price_indexes: 'ref_period',
  price_observations: 'observed_on',
  rooms: 'created_at',
  crew: 'name',
}

const sb = (): Backend => {
  const c = supabase!
  const fail = (e: { message: string } | null) => {
    if (e) throw new Error(e.message)
  }
  return {
    async list(table) {
      const q = c.from(table).select('*').order(ORDER[table] ?? (table === 'company_settings' ? 'id' : 'created_at'), { ascending: false })
      const { data, error } = table === 'activity' ? await q.limit(300) : await q
      fail(error)
      return (data ?? []) as never
    },
    async get(table, id) {
      const { data, error } = await c.from(table).select('*').eq('id', id).maybeSingle()
      fail(error)
      return data as never
    },
    async insert(table, row) {
      const { data, error } = await c.from(table).insert(row as never).select().single()
      fail(error)
      return data as never
    },
    async update(table, id, patch) {
      const { data, error } = await c.from(table).update(patch as never).eq('id', id).select().single()
      fail(error)
      return data as never
    },
    async remove(table, id) {
      const { error } = await c.from(table).delete().eq('id', id)
      fail(error)
    },
    async rpc(fn, args) {
      const { data, error } = await c.rpc(fn, args)
      fail(error)
      return data as never
    },
    async invoke(fn, body) {
      const { data, error } = await c.functions.invoke(fn, { body })
      if (error) {
        let msg = error.message
        try {
          const ctx = (error as unknown as { context?: Response }).context
          if (ctx) msg = (await ctx.json()).error ?? msg
        } catch {
          /* keep message */
        }
        throw new Error(msg)
      }
      if (data?.error) throw new Error(data.error)
      return data as never
    },
  }
}

export const db: Backend = isDemo ? demoBackend : sb()

export async function logActivity(entity_type: string, entity_id: string | undefined, action: string, message: string) {
  try {
    await db.insert('activity', { entity_type, entity_id, action, message, actor: 'staff' })
  } catch {
    /* non-critical */
  }
}
