import type { Staff } from './types'

export type Role = Staff['role']

/** Access levels, highest first. Keep in step with public.role_rank() in the database. */
export const ROLES: { value: Role; label: string; summary: string; can: string[] }[] = [
  {
    value: 'owner',
    label: 'Owner',
    summary: 'The company account. Full control, including who owns the platform.',
    can: ['Everything a super admin can do', 'Grant or remove ownership', 'Cannot be removed while it is the only owner'],
  },
  {
    value: 'super_admin',
    label: 'Super admin',
    summary: 'Every right and privilege, except changing or removing an owner.',
    can: ['Invite, change and remove anyone below owner', 'Company settings, payments and integrations', 'All jobs, documents, invoices and payments'],
  },
  {
    value: 'admin',
    label: 'Admin',
    summary: 'Runs the office: settings, all jobs, and the admins and members on the team.',
    can: ['Invite, change and remove admins and members', 'Company settings, payments and integrations', 'All jobs, documents, invoices and payments'],
  },
  {
    value: 'member',
    label: 'Member',
    summary: 'Day-to-day work on inquiries, clients, projects, documents, invoices and payments.',
    can: ['Inquiries, clients and projects', 'Work authorizations, certificates, estimates and invoices', 'View settings and the team'],
  },
]

export const RANK: Record<Role, number> = { owner: 4, super_admin: 3, admin: 2, member: 1 }
export const roleLabel = (r?: string | null) => ROLES.find((x) => x.value === r)?.label ?? 'Member'
export const isAdminRole = (r?: string | null) => !!r && (RANK[r as Role] ?? 0) >= 2
/** Roles a person may give (never above their own; only an owner makes owners). */
export const grantableRoles = (me?: Role | null) => ROLES.filter((r) => me && RANK[r.value] <= RANK[me] && (r.value !== 'owner' || me === 'owner'))
/** Whether `me` may change or remove `target` (never yourself, never someone above you). */
export const canManage = (me: Staff | null | undefined, target: Staff) =>
  !!me && me.id !== target.id && isAdminRole(me.role) && RANK[target.role] <= RANK[me.role] && (target.role !== 'owner' || me.role === 'owner')
