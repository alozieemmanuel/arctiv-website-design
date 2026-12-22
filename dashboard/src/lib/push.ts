// Phone and desktop notifications for the team (Web Push).
import { basePath, functionsUrl, isDemo, supabase } from './supabase'

export type PushState = 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on'

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** Registers the service worker that shows notifications while the dashboard is closed. */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || isDemo) return
  navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/` }).catch((e) => console.warn('Service worker', e))
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration(`${basePath}/`)
  return reg ?? navigator.serviceWorker.register(`${basePath}/sw.js`, { scope: `${basePath}/` })
}

/** Where this device stands. On iPhone and iPad, notifications only work from the Home Screen app. */
export async function pushState(): Promise<PushState> {
  if (isIos() && !isStandalone()) return 'needs-install'
  if (!pushSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'denied'
  if (Notification.permission !== 'granted') return 'off'
  const sub = await (await registration()).pushManager.getSubscription()
  return sub ? 'on' : 'off'
}

function keyBytes(b64url: string) {
  const s = b64url.replace(/-/g, '+').replace(/_/g, '/')
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function save(sub: PushSubscription) {
  const j = sub.toJSON()
  const { error } = await supabase!.rpc('save_push_subscription', {
    p_endpoint: j.endpoint,
    p_p256dh: j.keys?.p256dh,
    p_auth: j.keys?.auth,
    p_user_agent: navigator.userAgent,
  })
  if (error) throw new Error(error.message)
}

/** Asks for permission (must run from a tap or click) and saves this device. */
export async function enablePush(): Promise<PushState> {
  if (isDemo) throw new Error('Notifications are not available in demo mode')
  const state = await pushState()
  if (state === 'needs-install' || state === 'unsupported') return state
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off'
  const reg = await registration()
  await navigator.serviceWorker.ready
  let sub = await reg.pushManager.getSubscription()
  if (!sub) {
    const res = await fetch(`${functionsUrl}/push-notify`)
    const { publicKey } = await res.json()
    if (!publicKey) throw new Error('Could not reach the notification service')
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
  }
  await save(sub)
  return 'on'
}

/** Turns notifications off on this device only. */
export async function disablePush() {
  const sub = await (await registration()).pushManager.getSubscription()
  if (!sub) return
  await supabase?.from('push_subscriptions').delete().eq('endpoint', sub.endpoint)
  await sub.unsubscribe()
}

/** Keeps this device's subscription saved to whoever is signed in (it can change or expire). */
export async function syncPush() {
  if (isDemo || !pushSupported() || Notification.permission !== 'granted') return
  try {
    const reg = await navigator.serviceWorker.getRegistration(`${basePath}/`)
    const sub = await reg?.pushManager.getSubscription()
    if (sub) await save(sub)
    else await enablePush()
  } catch (e) {
    console.warn('Notifications', e)
  }
}

/** Sends a test notification to every device of the signed-in person. */
export async function sendTestPush(): Promise<{ devices: number; sent: number }> {
  const { data, error } = await supabase!.functions.invoke('push-notify', { body: { test: true } })
  if (error) throw new Error(error.message)
  return data
}
