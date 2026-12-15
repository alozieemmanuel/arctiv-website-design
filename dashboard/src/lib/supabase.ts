import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Demo mode runs entirely in the browser with sample data (no Supabase needed). */
export const isDemo = !url || !key || new URLSearchParams(location.search).has('demo') || localStorage.getItem('arctiv-demo') === '1'

export const supabase: SupabaseClient | null = !isDemo ? createClient(url!, key!) : null

export const functionsUrl = url ? `${url.replace(/\/$/, '')}/functions/v1` : ''

/** Path the app is served under, e.g. "/dashboard" on arctiv.ca ("" at a domain root). */
export const basePath = import.meta.env.BASE_URL.replace(/\/$/, '')
/** Absolute URL to a page of this app, e.g. appUrl('/pay/abc') → https://arctiv.ca/dashboard/pay/abc */
export const appUrl = (path = '/') => `${location.origin}${basePath}${path}`
/** URL of a file in /public, respecting the base path. */
export const asset = (file: string) => `${import.meta.env.BASE_URL}${file}`
