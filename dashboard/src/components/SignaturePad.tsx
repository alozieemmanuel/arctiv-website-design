import { useEffect, useRef, useState } from 'react'
import { Eraser } from 'lucide-react'
import { Button, Checkbox, Field, Input, Modal, Tabs } from './ui'

/** Renders a typed signature to a PNG so every signature is stored the same way. */
function typedToPng(name: string) {
  const c = document.createElement('canvas')
  c.width = 900
  c.height = 200
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#0B1F3A'
  ctx.font = '600 96px Caveat, "Brush Script MT", cursive'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, 20, 105, 860)
  return c.toDataURL('image/png')
}

function DrawPad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const drawing = useRef(false)
  const dirty = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    const c = ref.current!
    const ratio = window.devicePixelRatio || 1
    c.width = c.offsetWidth * ratio
    c.height = c.offsetHeight * ratio
    const ctx = c.getContext('2d')!
    ctx.scale(ratio, ratio)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#0B1F3A'
    ctx.lineWidth = 2.2
  }, [])

  const pos = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  const down = (e: React.PointerEvent) => {
    ref.current!.setPointerCapture(e.pointerId)
    drawing.current = true
    last.current = pos(e)
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    const ctx = ref.current!.getContext('2d')!
    const p = pos(e)
    ctx.beginPath()
    ctx.moveTo(last.current!.x, last.current!.y)
    ctx.lineTo(p.x, p.y)
    ctx.stroke()
    last.current = p
    dirty.current = true
  }
  const up = () => {
    if (!drawing.current) return
    drawing.current = false
    if (dirty.current) onChange(ref.current!.toDataURL('image/png'))
  }
  const clear = () => {
    const c = ref.current!
    c.getContext('2d')!.clearRect(0, 0, c.width, c.height)
    dirty.current = false
    onChange(null)
  }

  return (
    <div className="relative">
      <canvas
        ref={ref}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="w-full h-[150px] rounded-xl border border-dashed border-ink-300 bg-ink-50/50 touch-none cursor-crosshair"
      />
      <div className="absolute left-4 right-4 bottom-8 border-b border-ink-300 pointer-events-none" />
      <span className="absolute left-4 bottom-3 text-2xs text-ink-400 pointer-events-none">Sign above the line</span>
      <button type="button" onClick={clear} className="absolute top-2 right-2 inline-flex items-center gap-1 h-6 px-2 rounded-md bg-white border border-ink-200 text-2xs text-ink-600 hover:bg-ink-50">
        <Eraser className="w-3 h-3" /> Clear
      </button>
    </div>
  )
}

export interface SignResult {
  name: string
  title: string
  image: string
  method: 'drawn' | 'typed'
}

export function SignDialog({
  open,
  onClose,
  onSubmit,
  heading,
  defaultName = '',
  askTitle,
  consentText,
  submitLabel = 'Sign document',
}: {
  open: boolean
  onClose: () => void
  onSubmit: (r: SignResult) => Promise<void> | void
  heading: string
  defaultName?: string
  askTitle?: boolean
  consentText: string
  submitLabel?: string
}) {
  const [mode, setMode] = useState<'type' | 'draw'>('type')
  const [name, setName] = useState(defaultName)
  const [title, setTitle] = useState('')
  const [drawn, setDrawn] = useState<string | null>(null)
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open) {
      setName(defaultName)
      setAgree(false)
      setDrawn(null)
    }
  }, [open, defaultName])

  const ready = name.trim().length > 1 && agree && (mode === 'type' || drawn)

  const submit = async () => {
    setBusy(true)
    try {
      await onSubmit({ name: name.trim(), title: title.trim(), method: mode === 'type' ? 'typed' : 'drawn', image: mode === 'type' ? typedToPng(name.trim()) : drawn! })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Sign electronically"
      subtitle={heading}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="accent" disabled={!ready} loading={busy} onClick={submit}>{submitLabel}</Button>
        </>
      }
    >
      <div className="space-y-3.5">
        <div className={askTitle ? 'grid grid-cols-2 gap-3' : ''}>
          <Field label="Full legal name" required>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Jane Smith" autoFocus />
          </Field>
          {askTitle && (
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Property Manager" />
            </Field>
          )}
        </div>
        <div className="flex items-center justify-between">
          <span className="label mb-0">Signature</span>
          <Tabs value={mode} onChange={setMode} items={[{ value: 'type', label: 'Type' }, { value: 'draw', label: 'Draw' }]} />
        </div>
        {mode === 'type' ? (
          <div className="h-[150px] rounded-xl border border-dashed border-ink-300 bg-ink-50/50 flex items-center px-6 relative">
            <span className="font-['Caveat'] text-[44px] text-navy-900 truncate">{name || <span className="text-ink-300">Your signature</span>}</span>
            <div className="absolute left-4 right-4 bottom-8 border-b border-ink-300" />
          </div>
        ) : (
          <DrawPad onChange={setDrawn} />
        )}
        <div className="rounded-lg bg-ink-50 border border-ink-150 p-3">
          <Checkbox checked={agree} onChange={setAgree} label={<span className="text-xs leading-relaxed text-ink-700">{consentText}</span>} />
        </div>
      </div>
    </Modal>
  )
}
