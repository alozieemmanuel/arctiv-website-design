import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { db } from './db'
import { supabase } from './supabase'
import type { Tables, TableName } from './types'

type Entry = { data: unknown[] | null; loading: boolean; error?: string; promise?: Promise<void> }
const cache = new Map<TableName, Entry>()
const listeners = new Map<TableName, Set<() => void>>()
const channels = new Set<TableName>()

function emit(t: TableName) {
  listeners.get(t)?.forEach((l) => l())
}

async function load(t: TableName) {
  const e = cache.get(t) ?? { data: null, loading: true }
  const promise = db
    .list(t)
    .then((rows) => {
      cache.set(t, { data: rows, loading: false })
    })
    .catch((err: Error) => {
      cache.set(t, { data: e.data ?? [], loading: false, error: err.message })
    })
    .finally(() => emit(t))
  cache.set(t, { ...e, loading: e.data === null, promise })
  return promise
}

export function invalidate(...tables: TableName[]) {
  tables.forEach((t) => {
    if (cache.has(t)) load(t)
  })
}

function subscribeRealtime(t: TableName) {
  if (!supabase || channels.has(t) || !['inquiries', 'invoices', 'payments', 'documents', 'activity', 'calls', 'text_messages', 'time_entries'].includes(t)) return
  channels.add(t)
  supabase
    .channel(`rt-${t}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: t }, () => load(t))
    .subscribe()
}

export function useTable<K extends TableName>(t: K) {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (!listeners.has(t)) listeners.set(t, new Set())
      listeners.get(t)!.add(cb)
      return () => listeners.get(t)!.delete(cb)
    },
    [t],
  )
  const snap = useSyncExternalStore(subscribe, () => cache.get(t))
  useEffect(() => {
    if (!cache.has(t)) load(t)
    subscribeRealtime(t)
  }, [t])
  return {
    data: (snap?.data ?? []) as Tables[K][],
    loading: !snap || snap.loading,
    error: snap?.error,
    reload: () => load(t),
  }
}

export function useRow<K extends TableName>(t: K, id?: string | number) {
  const { data, loading } = useTable(t)
  const row = data.find((r) => String((r as { id: unknown }).id) === String(id)) ?? null
  return { row, loading }
}

export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error?: string }>({ data: null, loading: true })
  useEffect(() => {
    let alive = true
    setState((s) => ({ ...s, loading: true }))
    fn()
      .then((data) => alive && setState({ data, loading: false }))
      .catch((e: Error) => alive && setState({ data: null, loading: false, error: e.message }))
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return state
}

export function useCompany() {
  const { data, loading } = useTable('company_settings')
  return { company: data[0] ?? null, loading }
}
