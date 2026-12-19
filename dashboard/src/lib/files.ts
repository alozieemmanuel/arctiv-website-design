import { useEffect, useState } from 'react'
import { supabase, isDemo } from './supabase'
import { uid } from './calc'

const BUCKET = 'job-files'

/** Shrink a photo before upload so phones on site don't push 8 MB files. */
export async function shrinkImage(file: File, maxSide: number, quality = 0.82): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.type === 'image/heic' || file.type === 'image/heif') return file
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image()
      i.onload = () => res(i)
      i.onerror = rej
      i.src = url
    })
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale)
    const h = Math.round(img.naturalHeight * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    return await new Promise<Blob>((res) => canvas.toBlob((b) => res(b ?? file), 'image/jpeg', quality))
  } catch {
    return file
  } finally {
    URL.revokeObjectURL(url)
  }
}

const toDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = rej
    r.readAsDataURL(b)
  })

/** Upload a job photo or receipt. Returns the path to store on the row. */
export async function uploadJobFile(folder: string, file: File): Promise<string> {
  const isPdf = file.type === 'application/pdf'
  if (isDemo || !supabase) {
    // Demo mode keeps a small copy in the browser
    if (isPdf) throw new Error('PDF receipts can be uploaded in the live Hub. In the demo, use a photo.')
    return toDataUrl(await shrinkImage(file, 900, 0.7))
  }
  const blob = isPdf ? file : await shrinkImage(file, 2000)
  const ext = isPdf ? 'pdf' : blob.type === 'image/jpeg' ? 'jpg' : (file.name.split('.').pop() || 'jpg').toLowerCase()
  const path = `${folder}/${new Date().toISOString().slice(0, 10)}-${uid()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: isPdf ? 'application/pdf' : blob.type || file.type, upsert: false })
  if (error) throw new Error(error.message)
  return path
}

const PLAN_TYPES: Record<string, string> = { json: 'application/json', usdz: 'model/vnd.usdz+zip', zip: 'application/zip', dxf: 'application/dxf', pdf: 'application/pdf', esx: 'application/octet-stream' }

/** Upload a plan or scan from any app (RoomPlan JSON, magicplan PDF, ESX, DXF, images). Images are resized. */
export async function uploadPlanFile(folder: string, file: File): Promise<string> {
  if (file.type.startsWith('image/')) return uploadJobFile(folder, file)
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase()
  if (isDemo || !supabase) {
    if (file.size > 1_500_000) throw new Error('Large scan files can be uploaded in the live Hub. In the demo, keep files under 1.5 MB.')
    return toDataUrl(file)
  }
  const path = `${folder}/${new Date().toISOString().slice(0, 10)}-${uid()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: PLAN_TYPES[ext] ?? 'application/octet-stream', upsert: false })
  if (error) throw new Error(error.message)
  return path
}

export async function removeJobFile(path?: string | null) {
  if (!path || path.startsWith('data:') || isDemo || !supabase) return
  await supabase.storage.from(BUCKET).remove([path])
}

const cache = new Map<string, { url: string; exp: number }>()

/** Short-lived links to private files (the bucket is staff-only). */
export async function fileUrls(paths: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  const need: string[] = []
  const now = Date.now()
  for (const p of paths) {
    if (!p) continue
    if (p.startsWith('data:') || p.startsWith('http')) out[p] = p
    else if ((cache.get(p)?.exp ?? 0) > now) out[p] = cache.get(p)!.url
    else need.push(p)
  }
  if (need.length && supabase) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(need, 60 * 60)
    for (const d of data ?? []) {
      if (d.path && d.signedUrl) {
        out[d.path] = d.signedUrl
        cache.set(d.path, { url: d.signedUrl, exp: now + 50 * 60 * 1000 })
      }
    }
  }
  return out
}

export function useFileUrls(paths: (string | null | undefined)[]) {
  const key = paths.filter(Boolean).join('|')
  const [urls, setUrls] = useState<Record<string, string>>({})
  useEffect(() => {
    let alive = true
    fileUrls(key ? key.split('|') : []).then((u) => alive && setUrls(u))
    return () => {
      alive = false
    }
  }, [key])
  return urls
}

export const isPdfPath = (p?: string | null) => !!p && /\.pdf$/i.test(p)
