import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// Arctiv Hub production project. The anon key is public by design (it ships in every
// browser bundle); row-level security in the database protects the data.
const PROD_URL = 'https://ujsyjjfpqpacqeqfgpgo.supabase.co'
const PROD_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVqc3lqamZwcXBhY3FlcWZncGdvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTczNTE4NjIsImV4cCI6MjExMjkyNzg2Mn0.NLGMp1EIEcAtBcXur5LvsPgww2jpp7dkqtdiSN5r6PY'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined) || PROD_URL
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) || PROD_ANON_KEY

/** Demo mode runs entirely in the browser with sample data — open the app with ?demo. */
if (new URLSearchParams(location.search).has('demo')) localStorage.setItem('arctiv-demo', '1')
export const isDemo = localStorage.getItem('arctiv-demo') === '1'

export const supabase: SupabaseClient | null = !isDemo ? createClient(url, key) : null

export const functionsUrl = url ? `${url.replace(/\/$/, '')}/functions/v1` : ''

/** Path the app is served under, e.g. "/dashboard" on arctiv.ca ("" at a domain root). */
export const basePath = import.meta.env.BASE_URL.replace(/\/$/, '')
/** Absolute URL to a page of this app, e.g. appUrl('/pay/abc') → https://arctiv.ca/dashboard/pay/abc */
export const appUrl = (path = '/') => `${location.origin}${basePath}${path}`
/** URL of a file in /public, respecting the base path. */
export const asset = (file: string) => `${import.meta.env.BASE_URL}${file}`
