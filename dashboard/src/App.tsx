import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { Clock } from 'lucide-react'
import { AuthProvider, useAuth } from '@/lib/auth'
import { basePath, isDemo } from '@/lib/supabase'
import { Layout } from '@/components/Layout'
import { Spinner, Button } from '@/components/ui'
import { Login } from '@/pages/Login'
import { Overview } from '@/pages/Overview'
import { Inquiries } from '@/pages/Inquiries'
import { Clients, ClientDetail } from '@/pages/Clients'
import { Projects, ProjectDetail } from '@/pages/Projects'
import { InvoiceList } from '@/pages/Invoices'
import { InvoiceEditor } from '@/pages/InvoiceEditor'
import { InvoiceView } from '@/pages/InvoiceView'
import { DocumentList, DocumentEditor, DocumentView } from '@/pages/Documents'
import { Payments } from '@/pages/Payments'
import { Settings } from '@/pages/Settings'
import { PayPage } from '@/pages/public/PayPage'
import { SignPage } from '@/pages/public/SignPage'
import { PortalPage } from '@/pages/public/PortalPage'
import { VerifyPage } from '@/pages/public/VerifyPage'
import { Welcome } from '@/pages/Welcome'
import { Schedule } from '@/pages/Schedule'
import { Expenses } from '@/pages/Expenses'
import { DryingReport } from '@/pages/ProjectField'
import { PriceBook } from '@/pages/PriceBook'
import { TimeClock } from '@/pages/TimeClock'
import { EquipmentPage } from '@/pages/Equipment'
import { Reports } from '@/pages/Reports'
import { Calls } from '@/pages/Calls'

function Protected() {
  const { ready, session, staff, signOut } = useAuth()
  if (isDemo) return <Layout />
  if (!ready) return <div className="min-h-screen flex items-center justify-center"><Spinner className="w-6 h-6" /></div>
  if (!session) return <Navigate to="/login" replace />
  // Invited but not finished joining yet: choose a name and password first
  if (staff && !staff.joined_at) return <Navigate to="/welcome" replace />
  if (!staff?.active)
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-sm text-center">
          <div className="w-11 h-11 rounded-xl bg-copper-50 text-copper-600 flex items-center justify-center mx-auto mb-4"><Clock className="w-5 h-5" /></div>
          <h1 className="text-base font-semibold">Waiting for approval</h1>
          <p className="text-sm text-ink-500 mt-1.5">Your account ({session.user.email}) was created. An Arctiv admin needs to approve access in Settings → Team.</p>
          <Button className="mt-5" onClick={signOut}>Sign out</Button>
        </div>
      </div>
    )
  return <Layout />
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter basename={basePath || undefined}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/welcome" element={<Welcome />} />
          <Route path="/pay/:token" element={<PayPage />} />
          <Route path="/sign/:token" element={<SignPage />} />
          <Route path="/portal/:token" element={<PortalPage />} />
          <Route path="/verify/:code" element={<VerifyPage />} />
          <Route element={<Protected />}>
            <Route index element={<Overview />} />
            <Route path="inquiries" element={<Inquiries />} />
            <Route path="clients" element={<Clients />} />
            <Route path="clients/:id" element={<ClientDetail />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:id" element={<ProjectDetail />} />
            <Route path="projects/:id/drying-report" element={<DryingReport />} />
            <Route path="schedule" element={<Schedule />} />
            <Route path="expenses" element={<Expenses />} />
            <Route path="price-book" element={<PriceBook />} />
            <Route path="time-clock" element={<TimeClock />} />
            <Route path="equipment" element={<EquipmentPage />} />
            <Route path="reports" element={<Reports />} />
            <Route path="calls" element={<Calls />} />
            <Route path="invoices" element={<InvoiceList kind="invoice" key="inv" />} />
            <Route path="invoices/new" element={<InvoiceEditor kind="invoice" key="new-inv" />} />
            <Route path="invoices/:id" element={<InvoiceView />} />
            <Route path="invoices/:id/edit" element={<InvoiceEditor />} />
            <Route path="estimates" element={<InvoiceList kind="estimate" key="est" />} />
            <Route path="estimates/new" element={<InvoiceEditor kind="estimate" key="new-est" />} />
            <Route path="payments" element={<Payments />} />
            <Route path="authorizations" element={<DocumentList kind="work_authorization" key="wa" />} />
            <Route path="authorizations/new" element={<DocumentEditor kind="work_authorization" key="new-wa" />} />
            <Route path="authorizations/:id" element={<DocumentView />} />
            <Route path="authorizations/:id/edit" element={<DocumentEditor />} />
            <Route path="certificates" element={<DocumentList kind="certificate" key="cos" />} />
            <Route path="certificates/new" element={<DocumentEditor kind="certificate" key="new-cos" />} />
            <Route path="certificates/:id" element={<DocumentView />} />
            <Route path="certificates/:id/edit" element={<DocumentEditor />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
      <Toaster position="bottom-right" toastOptions={{ style: { fontSize: 13, borderRadius: 12, border: '1px solid #EBEFF4', boxShadow: '0 10px 30px -8px rgba(11,31,58,0.18)' } }} />
    </AuthProvider>
  )
}
