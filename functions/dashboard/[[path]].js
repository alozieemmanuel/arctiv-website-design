// Cloudflare Pages (hosting for arctiv.ca). Runs only for dashboard pages: _routes.json sends /dashboard/assets/* straight to the files.
// Arctiv Hub is a single-page app under /dashboard: files (anything with a dot, e.g. /dashboard/assets/x.js,
// /dashboard/sw.js) are served as they are, and every other /dashboard path gets the dashboard's index.html,
// (a single-page-app fallback).
const SECURITY_HEADERS = {
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=(self), payment=(self), usb=(), interest-cohort=()',
  'Content-Security-Policy': "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; upgrade-insecure-requests",
  'X-Robots-Tag': 'noindex, nofollow',
}

export async function onRequest({ request, env }) {
  const url = new URL(request.url)
  const last = url.pathname.split('/').pop() ?? ''
  const isFile = last.includes('.')
  const upstream = await env.ASSETS.fetch(isFile ? request : new Request(new URL('/dashboard/', url), request))
  const res = new Response(upstream.body, upstream)
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.headers.set(k, v)
  return res
}
