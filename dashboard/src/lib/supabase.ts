import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Demo mode runs entirely in the browser with sample data (no Supabase needed). */
export const isDemo = !url || !key || new URLSearchParams(location.search).has('demo') || localStorage.getItem('arctiv-demo') === '1'

export const supabase: SupabaseClient | null = !isDemo ? createClient(url!, key!) : null

export const functionsUrl = url ? `${url.replace(/\/$/, '')}/functions/v1` : ''
