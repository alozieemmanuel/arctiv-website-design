import { useState, type ComponentProps } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui'
import { downloadPdf } from '@/lib/pdf'

/** Downloads the document on screen as a PDF file at once. If a browser can't make the file, it falls back to the print dialog. */
export function PdfButton({ filename, children = 'Download PDF', ...p }: { filename: string } & Omit<ComponentProps<typeof Button>, 'onClick' | 'loading'>) {
  const [busy, setBusy] = useState(false)
  return (
    <Button
      icon={<Download className="w-3.5 h-3.5" />}
      {...p}
      loading={busy}
      onClick={async () => {
        setBusy(true)
        try {
          await downloadPdf(filename)
        } catch (e) {
          console.error(e)
          const why = e instanceof Error ? e.message : String(e)
          toast.error('Could not create the PDF here. Opening print instead: choose "Save as PDF".', { description: why.slice(0, 140) })
          window.print()
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
    </Button>
  )
}
