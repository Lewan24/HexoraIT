import NotificationSettings from './NotificationSettings'
import MemberPicker from './MemberPicker'
import { contextItem } from './ui/contextItems'
import LanguageSwitcher from "./LanguageSwitcher"

import { tr, useLocale } from "../i18n"

import { useState, useEffect, useSyncExternalStore } from "react"

import {
  User,
  Building2,
  Bell,
  Shield,
  Info,
  Plus,
  Trash2,
  Edit2,
  Check,
  X,
  LogOut,
  Key,
  Monitor,
  Globe,
  Moon,
  Sun,
  ChevronRight,
  Search,
  SlidersHorizontal,
  ArrowLeftRight,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  ExternalLink,
  History,
} from "lucide-react"

import { useApp } from "../context/useApp"

import { useAuth } from "../context/useAuth"

import applicationLogo from "../../public/logo/HexoraIT_HexLogoNoBg.png"

import { versionApi, organizationsApi } from "../api/resources"

import { ApiError } from "../api/http"

import { setTheme, getTheme, subscribeTheme, getAppearance, setAppearance } from "../lib/theme"

import type {
  OrganizationInput,
  OrgMembership,
  OrgMember,
  OrgRole,
  OrganizationSummary,
} from "../api/types"

import type { NavigateWorkspace } from "../App"

import OrganizationCreateModal from "./OrganizationCreateModal"
import OrganizationArchiveButton from "./OrganizationArchiveButton"
import OrganizationCustomization from "./OrganizationCustomization"
import OrganizationRoles from "./OrganizationRoles"
import OrganizationDataTransfer from "./OrganizationDataTransfer"
import OrganizationActivity from "./OrganizationActivity"
import { config } from "../../config"
import { resetDemoData } from "../demo"

import { closeWorkspacePanel, openWorkspacePanel, useWorkspaceParam } from "../lib/workspaceHistory"

type Section = "activity" | "data-transfer" | "customization" | "profile" | "organizations" | "roles" | "appearance" | "security" | "notifications" | "about"

const SECTIONS: {
  id: Section
  label: string
  icon: React.ReactNode
  desc: string
}[] = [
  { id: "activity", label: "Organization activity", icon: <History size={16} />, desc: "Activity history and retention" },
  { id: "data-transfer", label: "Export and import data", icon: <ArrowLeftRight size={16} />, desc: "Organization archives and recovery" },
  { id: "customization", label: "Customize organization", icon: <SlidersHorizontal size={16} />, desc: "Choose modules for the whole organization" },
  {
    id: "roles",
    label: "Organization roles",
    icon: <ShieldCheck size={16} />,
    desc: "Configure permissions for the current organization",
  },

  {
    id: "profile",
    label: "Profile",
    icon: <User size={16} />,
    desc: "Your account information",
  },

  {
    id: "organizations",
    label: "Organizations",
    icon: <Building2 size={16} />,
    desc: "Manage your organizations",
  },

  {
    id: "appearance",
    label: "Appearance",
    icon: <Monitor size={16} />,
    desc: "Theme and display preferences",
  },

  {
    id: "security",
    label: "Security",
    icon: <Shield size={16} />,
    desc: "Password and access settings",
  },

  {
    id: "notifications",
    label: "Notifications",
    icon: <Bell size={16} />,
    desc: "Alert preferences",
  },

  {
    id: "about",
    label: "About",
    icon: <Info size={16} />,
    desc: "Version and changelog",
  },
]

const ACCENT_COLORS = [
  { name: "Indigo", value: "#4f46e5" },
  { name: "Blue", value: "#2563eb" },

  { name: "Violet", value: "#7c3aed" },

  { name: "Emerald", value: "#059669" },

  { name: "Rose", value: "#e11d48" },

  { name: "Amber", value: "#d97706" },

  { name: "Cyan", value: "#0891b2" },
]

function inp(err?: string) {
  return `w-full px-3 py-2 rounded-lg bg-navy-700 border text-ink-primary text-sm placeholder:text-ink-muted focus:outline-none transition-colors disabled:opacity-50 ${
    err ? "border-red-500/50" : "border-edge-default focus:border-blue-500"
  }`
}

function SectionCard({ children }: { children: React.ReactNode }) {
  useLocale()

  return (
    <div className="bg-navy-800 border border-edge-subtle rounded-xl overflow-hidden">
      {children}
    </div>
  )
}

function SectionHeader({
  title,
  desc,
  action,
}: {
  title: string
  desc?: string
  action?: React.ReactNode
}) {
  useLocale()

  return (
    <div className="flex flex-wrap gap-3 items-center justify-between px-5 py-4 border-b border-edge-subtle">
      <div>
        <h3 className="text-sm font-semibold text-ink-primary">{title}</h3>
        {desc && <p className="text-[11px] text-ink-muted mt-0.5">{desc}</p>}
      </div>
      {action}
    </div>
  )
}

function Row({
  label,
  sub,
  children,
}: {
  label: string
  sub?: string
  children?: React.ReactNode
}) {
  useLocale()

  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 border-b border-edge-subtle last:border-0">
      <div>
        <p className="text-xs font-medium text-ink-secondary">{label}</p>
        {sub && <p className="text-[11px] text-ink-muted mt-0.5">{sub}</p>}
      </div>
      {children}
    </div>
  )
}

function Toggle({
  value,
  onChange,
}: {
  value: boolean
  onChange: (v: boolean) => void
}) {
  useLocale()

  return (
    <button
      role="switch" aria-checked={value} aria-label={tr("Monospace font for data")}
      onClick={() => onChange(!value)}
      className={`relative inline-flex w-10 h-5 rounded-full border transition-all ${
        value
          ? "bg-blue-500 border-blue-600"
          : "bg-navy-600 border-edge-default"
      }`}
    >
      <span
        className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
          value ? "left-5" : "left-0.5"
        }`}
      />
    </button>
  )
}

function ConfirmModal({
  title,
  message,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  title: string

  message: React.ReactNode

  confirmLabel: string

  busy: boolean

  onCancel: () => void

  onConfirm: () => void
}) {
  useLocale()

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      onClick={() => !busy && onCancel()}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative bg-navy-800 border border-red-500/30 rounded-2xl shadow-2xl w-full max-w-sm p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-10 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center mx-auto mb-4">
          <AlertTriangle size={18} className="text-red-400" />
        </div>
        <h3 className="text-sm font-semibold text-ink-primary text-center mb-1">
          {title}
        </h3>
        <p className="text-xs text-ink-muted text-center mb-5">{message}</p>
        <div className="flex gap-2">
          <button
            onClick={onCancel}
            disabled={busy}
            className="flex-1 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs transition-colors border border-edge-default disabled:opacity-40"
          >
            {tr("Cancel")}
          </button>
          <button
            onClick={onConfirm}
            disabled={busy}
            className="flex-1 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-medium transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
          >
            {busy && <Loader2 size={12} className="animate-spin" />}{" "}
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Org edit modal ──────────────────────────────────────────────────────────

function OrgEditModal({
  org,
  onClose,
  onSave,
}: {
  org: OrgMembership

  onClose: () => void

  onSave: (data: OrganizationInput) => Promise<void>
}) {
  useLocale()

  const [name, setName] = useState(org.name)

  const [desc, setDesc] = useState(org.description)

  const [color, setColor] = useState(org.color)

  const [submitting, setSubmitting] = useState(false)

  const COLORS = [
    "#2563eb",
    "#7c3aed",
    "#059669",
    "#dc2626",
    "#d97706",
    "#0891b2",
    "#be185d",
    "#374151",
  ]

  const submit = async () => {
    if (!name.trim() || submitting) return

    const initials = name
      .trim()
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2)

    setSubmitting(true)

    try {
      await onSave({ name: name.trim(), description: desc, color, initials })

      onClose()
    } catch {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      onClick={() => !submitting && onClose()}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden"
        style={{ animation: "modalIn 0.18s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle">
          <h2 className="text-sm font-semibold text-ink-primary">
            {tr("Edit Organization")}
          </h2>
          <button
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors disabled:opacity-40"
          >
            <X size={14} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">
              {tr("Name")}
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inp()}
              autoFocus
              disabled={submitting}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">
              {tr("Description")}
            </label>
            <input
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              className={inp()}
              disabled={submitting}
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-ink-secondary mb-2">
              {tr("Color")}
            </label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  onClick={() => !submitting && setColor(c)}
                  className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all"
                  style={{
                    backgroundColor: c,
                    borderColor: color === c ? "#fff" : "transparent",
                  }}
                >
                  {color === c && <Check size={10} className="text-white" />}
                </button>
              ))}
            </div>
          </div>
        </div>
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-edge-subtle bg-navy-900/40">
          <button
            onClick={() => !submitting && onClose()}
            disabled={submitting}
            className="px-3.5 py-1.5 rounded-lg bg-navy-700 hover:bg-navy-600 text-ink-secondary text-xs border border-edge-default transition-colors disabled:opacity-40"
          >
            {tr("Cancel")}
          </button>
          <button
            onClick={submit}
            disabled={submitting}
            className="px-3.5 py-1.5 rounded-lg text-white text-xs font-medium active:scale-95 transition-all disabled:opacity-60 flex items-center gap-1.5"
            style={{ backgroundColor: color }}
          >
            {submitting && <Loader2 size={11} className="animate-spin" />}
            {submitting ? tr("Saving…") : tr("Save")}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Members modal ────────────────────────────────────────────────────────────

function MembersModal({
  org,
  onClose,
}: {
  org: OrgMembership
  onClose: () => void
}) {
  useLocale()

  const { inviteMember, removeMember, toast } = useApp()

  const { user: currentUser } = useAuth()

  const [members, setMembers] = useState<OrgMember[] | null>(null)

  const [loading, setLoading] = useState(true)

  const [email, setEmail] = useState("")

  const [role, setRole] = useState<OrgRole>("Member")

  const [inviting, setInviting] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const [removingId, setRemovingId] = useState<string | null>(null)

  const canManage = org.role === "Owner" || org.role === "Admin"

  useEffect(() => {
    organizationsApi
      .getMembers(org.id)

      .then(setMembers)

      .catch(() => toast(tr("Failed to load members"), "error"))

      .finally(() => setLoading(false))

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [org.id])

  const handleInvite = async () => {
    if (!email.trim() || inviting) return

    setInviting(true)

    setError(null)

    try {
      const member = await inviteMember(org.id, email.trim(), role)

      setMembers((m) => (m ? [...m, member] : [member]))

      setEmail("")

      toast(
        tr("{{value1}} added", { value1: member.displayName || member.email }),
      )
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : tr("Failed to add member"),
      )
    } finally {
      setInviting(false)
    }
  }

  const handleRemove = async (userId: string) => {
    setRemovingId(userId)

    try {
      await removeMember(org.id, userId)

      setMembers((m) => m?.filter((x) => x.userId !== userId) ?? null)

      if (userId === currentUser?.id) onClose()
    } catch {
      // error toast already fired by AppProvider
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
      <div
        className="relative bg-navy-800 border border-edge-strong rounded-2xl shadow-2xl w-full max-w-xl max-h-[90dvh] flex flex-col overflow-y-auto"
        style={{ animation: "modalIn 0.18s ease-out" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-edge-subtle flex-shrink-0">
          <div>
            <h2 className="text-sm font-semibold text-ink-primary">
              {tr("Members —")} {org.name}
            </h2>
            <p className="text-[11px] text-ink-muted mt-0.5">
              {tr("Manage who has access to this organization")}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors"
          >
            <X size={14} />
          </button>
        </div>

        {canManage && !org.isArchived && !loading && (
          <div className="px-5 py-4 border-b border-edge-subtle shrink-0 space-y-3">
            <MemberPicker key={members?.length} orgId={org.id} email={email} disabled={inviting}
              onChange={value => { setEmail(value); setError(null) }} />
            <div className="flex flex-wrap gap-2">
              <select aria-label={tr("New member role")} value={role} onChange={e => setRole(e.target.value as OrgRole)}
                disabled={inviting} className="flex-auto min-w-0 px-3 py-2 rounded-lg bg-navy-700 border border-edge-default text-sm">
                <option value="Member">{tr("Member")}</option>
                {org.role === "Owner" && <option value="Admin">{tr("Admin")}</option>}
                <option value="ReadOnly">{tr("Read Only")}</option>
              </select>
              <button onClick={handleInvite} disabled={inviting || !email}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium disabled:opacity-50 flex items-center gap-2">
                {inviting ? <Loader2 size={16} className="animate-spin"/> : <Plus size={16}/>}
                {tr("Add member")}
              </button>
            </div>
            {error && <p role="alert" className="text-xs text-red-400">{error}</p>}
          </div>
        )}

        <div className="flex-1 min-h-28 overflow-y-auto divide-y divide-edge-subtle">
          {loading ? (
            <div className="flex items-center justify-center py-10">
              <Loader2 size={18} className="animate-spin text-ink-muted" />
            </div>
          ) : members && members.length > 0 ? (
            members.map((m) => {
              const isSelf = m.userId === currentUser?.id

              const isOwner = m.role === "Owner"

              const canRemoveOthers =
                canManage &&
                !isOwner &&
                (org.role === "Owner" || m.role !== "Admin")

              const showRemove =
                (isSelf && !isOwner) || (!isSelf && canRemoveOthers)

              return (
                <div
                  key={m.userId}
                  {...contextItem("members", m.userId, m.displayName || m.email, { link: false })}
                  className="flex items-center gap-3 px-5 py-3"
                >
                  <div className="w-8 h-8 rounded-full bg-blue-500/20 border border-blue-500/30 text-blue-400 flex items-center justify-center text-xs font-semibold flex-shrink-0">
                    {(m.displayName || m.email).slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-ink-primary truncate">
                      {m.displayName || m.email}
                      {isSelf ? tr(" (you)") : ""}
                    </p>
                    <p className="text-[10px] text-ink-muted truncate">
                      {m.email}
                    </p>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-navy-700 border border-edge-subtle text-ink-muted flex-shrink-0">
                    {m.customRoleName ?? tr(m.role)}
                  </span>
                  {showRemove && (
                    <button
                      data-context-action={tr(isSelf ? "Leave organization" : "Remove member")} data-context-danger="true"
                      onClick={() => handleRemove(m.userId)}
                      disabled={removingId === m.userId}
                      className="p-1.5 rounded-md text-ink-muted hover:text-red-400 hover:bg-navy-700 transition-colors disabled:opacity-40 flex-shrink-0"
                      title={
                        isSelf ? tr("Leave organization") : tr("Remove member")
                      }
                    >
                      {removingId === m.userId ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Trash2 size={12} />
                      )}
                    </button>
                  )}
                </div>
              )
            })
          ) : (
            <p className="px-5 py-8 text-center text-xs text-ink-muted">
              {tr("No members found")}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Sections ─────────────────────────────────────────────────────────────────

function ProfileSection() {
  useLocale()
  const { user, updateProfile } = useAuth()
  const { currentOrg } = useApp()
  const [name, setName] = useState(user?.displayName ?? "")
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState("")
  const changed = name.trim() !== user?.displayName
  const initials = (user?.displayName ?? "?").split(/\s+/).map(w => w[0]).join("").toUpperCase().slice(0, 2)

  async function save() {
    if (!name.trim() || !changed || saving) return
    setSaving(true)
    try {
      await updateProfile(name.trim())
      setName(name.trim())
      setStatus(tr("Profile saved"))
    } catch (error) {
      setStatus(error instanceof ApiError ? error.message : tr("Failed to save profile"))
    } finally { setSaving(false) }
  }

  return <div className="space-y-5">
    <SectionCard>
      <div className="flex items-center gap-4 p-5 sm:p-6 border-b border-edge-subtle">
        <span className="size-14 shrink-0 rounded-2xl bg-blue-600 text-white grid place-items-center text-xl font-semibold">{initials}</span>
        <div className="min-w-0 wrap-anywhere">
          <h3 className="font-semibold text-lg text-ink-primary">{user?.displayName}</h3>
          {currentOrg && <p className="mt-1 text-xs text-ink-muted">{tr(currentOrg.role)} · {currentOrg.name}</p>}
        </div>
      </div>
      <form onSubmit={e => { e.preventDefault(); void save() }}>
        <div className="p-5 sm:p-6 space-y-5">
          <label className="grid gap-2 text-sm font-medium text-ink-primary">{tr("Display name")}
            <input autoComplete="name" className={inp()} value={name} disabled={saving}
              onChange={e => { setName(e.target.value); setStatus("") }} />
          </label>
          <div className="space-y-1">
            <p className="text-sm font-medium text-ink-primary">{tr("Email")}</p>
            <p className="text-sm text-ink-secondary wrap-anywhere">{user?.email}</p>
            <p className="text-xs text-ink-muted">{tr("Contact an administrator to change your email address.")}</p>
          </div>
        </div>
        <div className="flex items-center justify-end flex-wrap gap-3 bg-navy-750 border-t border-edge-subtle px-5 py-4">
          <span role="status" className="mr-auto text-sm text-ink-secondary">{status}</span>
          {changed && <button type="button" className="audit-button" disabled={saving} onClick={() => {setName(user?.displayName ?? ""); setStatus("")}}>{tr("Cancel")}</button>}
          <button type="submit" className="inline-flex items-center gap-2 rounded-lg py-2.5 px-4 bg-blue-600 text-white text-sm font-medium hover:bg-blue-500 disabled:opacity-50" disabled={!changed || !name.trim() || saving}>
            {saving ? <Loader2 size={16} className="animate-spin"/> : <Check size={16}/>} {tr("Save changes")}
          </button>
        </div>
      </form>
    </SectionCard>
    <div className="grid sm:grid-cols-2 gap-3">
      {SECTIONS.filter(s => s.id === "security" || s.id === "appearance").map(s =>
        <button key={s.id} onClick={() => openWorkspacePanel("section", s.id)}
          className="group rounded-xl border border-edge-subtle bg-navy-800 p-4 flex gap-3 items-center text-left hover:border-blue-400 transition-colors">
          <span className="text-ink-link">{s.icon}</span>
          <span className="flex-1 text-sm font-medium">{tr(s.label)}<span className="block text-xs text-ink-muted mt-1">{tr(s.desc)}</span></span>
          <ChevronRight className="text-ink-muted group-hover:text-ink-link" size={16}/>
        </button>)}
    </div>
  </div>
}

function OrganizationsSection({ navigate }: { navigate: NavigateWorkspace }) {
  useLocale()

  const {
    orgs,
    currentOrg,
    switchOrg,
    updateOrg,
    deleteOrg,
    removeMember,
    restoreOrg,
    toast,
  } = useApp()

  const { user: currentUser } = useAuth()

  const [editTarget, setEditTarget] = useState<OrgMembership | null>(null)

  const [membersTarget, setMembersTarget] = useState<OrgMembership | null>(null)

  const [deleteTarget, setDeleteTarget] = useState<OrgMembership | null>(null)

  const [leaveTarget, setLeaveTarget] = useState<OrgMembership | null>(null)

  const [busyId, setBusyId] = useState<string | null>(null)

  const [addOpen, setAddOpen] = useState(false)

  const [deletedOrgs, setDeletedOrgs] = useState<OrganizationSummary[] | null>(
    null,
  )

  const [loadingDeleted, setLoadingDeleted] = useState(false)

  const [restoringId, setRestoringId] = useState<string | null>(null)

  const handleDelete = async () => {
    if (!deleteTarget) return

    setBusyId(deleteTarget.id)

    try {
      await deleteOrg(deleteTarget.id)

      setDeleteTarget(null)
    } catch {
      // error toast already fired
    } finally {
      setBusyId(null)
    }
  }

  const handleLeave = async () => {
    if (!leaveTarget || !currentUser) return

    setBusyId(leaveTarget.id)

    try {
      await removeMember(leaveTarget.id, currentUser.id)

      toast(tr("Left {{value1}}", { value1: leaveTarget.name }), "info")

      setLeaveTarget(null)
    } catch {
      // error toast already fired
    } finally {
      setBusyId(null)
    }
  }

  const loadDeleted = async () => {
    setLoadingDeleted(true)

    try {
      setDeletedOrgs(await organizationsApi.getDeleted())
    } catch {
      toast(tr("Failed to load deleted organizations"), "error")
    } finally {
      setLoadingDeleted(false)
    }
  }

  const handleRestore = async (id: string) => {
    setRestoringId(id)

    try {
      await restoreOrg(id)

      setDeletedOrgs((prev) => prev?.filter((o) => o.id !== id) ?? null)
    } catch {
      // error toast already fired
    } finally {
      setRestoringId(null)
    }
  }

  return (
    <div className="space-y-4">
      <SectionCard>
        <SectionHeader
          title={tr("Organizations")}
          desc={tr("Organizations configured: {{count}}", {
            count: orgs.length,
          })}
          action={
            <button
              onClick={() => setAddOpen(!addOpen)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-all"
              style={{ boxShadow: "0 1px 8px rgba(37,99,235,0.3)" }}
            >
              <Plus size={11} /> {tr("Add")}{" "}
            </button>
          }
        />

        {addOpen && <OrganizationCreateModal onClose={() => setAddOpen(false)} />}

        <div className="divide-y divide-edge-subtle">
          {orgs.map((org) => {
            const canManage = org.role === "Owner" || org.role === "Admin"

            const isOwner = org.role === "Owner"

            const busy = busyId === org.id

            return (
              <div
                key={org.id}
                {...contextItem("organizations", org.id, org.name, { link: false })}
                className={`flex items-center gap-3 px-5 py-4 flex-wrap ${
                  currentOrg?.id === org.id ? "bg-blue-500/5" : ""
                }`}
              >
                <div
                  className="w-9 h-9 rounded-lg flex items-center justify-center text-sm font-bold text-white flex-shrink-0"
                  style={{ backgroundColor: org.color }}
                >
                  {org.initials}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-medium text-ink-primary">
                      {org.name}
                    </p>
                    {currentOrg?.id === org.id && (
                      <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/25">
                        {tr("active")}
                      </span>
                    )}
                    {org.isArchived && <span className="text-[10px] text-amber-400">{tr('Archived')}</span>}
                    {org.isTemporary && <span className="text-[10px] text-ink-muted">{tr('Temporary engagement')}</span>}
                    <span className="text-[9px] font-mono px-1.5 py-0.5 rounded-full bg-navy-700 text-ink-muted border border-edge-subtle">
                      {tr(org.role)}
                    </span>
                  </div>
                  {org.description && (
                    <p className="text-xs text-ink-muted mt-0.5">
                      {org.description}
                    </p>
                  )}
                </div>
                <div className="flex gap-1 flex-shrink-0 flex-wrap">
                  <OrganizationArchiveButton org={org} onChanged={() => { if (currentOrg?.id === org.id && !org.isArchived) navigate('home') }} />
                  {canManage && !org.isArchived && <button data-context-action={tr('Customize organization')} onClick={() => { switchOrg(org.id); navigate('organization-customization', undefined, { organizationId: org.id }) }} className="rounded-lg border border-blue-500/20 px-2.5 py-1.5 text-xs text-blue-400">{tr('Customize organization')}</button>}
                  {!org.isArchived && currentOrg?.id !== org.id && (
                    <button
                      data-context-action={tr("Switch")}
                      onClick={() => {
                        switchOrg(org.id)
                        navigate("dashboard", undefined, { organizationId: org.id })
                        toast(
                          tr("Switched to {{value1}}", { value1: org.name }),
                          "info",
                        )
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-navy-700 text-ink-secondary text-xs border border-edge-default hover:bg-navy-600 transition-colors"
                    >
                      {tr("Switch")}{" "}
                    </button>
                  )}
                  {canManage && (
                    <button
                      data-context-action={tr("Members")}
                      onClick={() => setMembersTarget(org)}
                      className="px-2.5 py-1.5 rounded-lg bg-navy-700 text-ink-secondary text-xs border border-edge-default hover:bg-navy-600 transition-colors"
                    >
                      {tr("Members")}{" "}
                    </button>
                  )}
                  {canManage && (
                    <button
                      data-context-action={tr("Edit")}
                      onClick={() => setEditTarget(org)}
                      className="p-1.5 rounded-md text-ink-muted hover:text-ink-primary hover:bg-navy-700 transition-colors"
                    >
                      <span className="flex items-center gap-1.5 text-xs"><Edit2 size={13} />{tr("Edit")}</span>
                    </button>
                  )}
                  {isOwner ? (
                    <button
                      data-context-action={tr("Delete organization")} data-context-danger="true"
                      onClick={() => setDeleteTarget(org)}
                      disabled={busy}
                      title={tr("Delete organization")}
                      className="p-1.5 rounded-md text-ink-muted hover:text-red-400 hover:bg-navy-700 transition-colors disabled:opacity-40"
                    >
                      <span className="flex items-center gap-1.5 text-xs"><Trash2 size={13} />{tr("Delete")}</span>
                    </button>
                  ) : (
                    <button
                      data-context-action={tr("Leave")} data-context-danger="true"
                      onClick={() => setLeaveTarget(org)}
                      disabled={busy}
                      className="px-2.5 py-1.5 rounded-lg text-red-400 text-xs border border-red-500/25 hover:bg-red-500/10 transition-colors disabled:opacity-40"
                    >
                      {tr("Leave")}{" "}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </SectionCard>

      <SectionCard>
        <SectionHeader
          title={tr("Deleted Organizations")}
          desc={tr(
            "Organizations you own that have been deleted can be restored here",
          )}
          action={
            <button
              onClick={loadDeleted}
              disabled={loadingDeleted}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-700 text-ink-secondary text-xs border border-edge-default hover:bg-navy-600 transition-colors disabled:opacity-50"
            >
              {loadingDeleted && <Loader2 size={11} className="animate-spin" />}{" "}
              {deletedOrgs ? tr("Refresh") : tr("Check")}
            </button>
          }
        />
        {deletedOrgs === null ? (
          <p className="px-5 py-6 text-xs text-ink-muted text-center">
            {tr('Click "Check" to look for deleted organizations you own.')}
          </p>
        ) : deletedOrgs.length === 0 ? (
          <p className="px-5 py-6 text-xs text-ink-muted text-center">
            {tr("No deleted organizations found.")}
          </p>
        ) : (
          <div className="divide-y divide-edge-subtle">
            {deletedOrgs.map((org) => (
              <div
                key={org.id}
                {...contextItem("deleted-organizations", org.id, org.name, { link: false })}
                className="flex items-center justify-between gap-3 px-5 py-3"
              >
                <p className="text-sm text-ink-primary">{org.name}</p>
                <button
                  data-context-action={tr("Restore")}
                  onClick={() => handleRestore(org.id)}
                  disabled={restoringId === org.id}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-all disabled:opacity-50"
                >
                  {restoringId === org.id && (
                    <Loader2 size={11} className="animate-spin" />
                  )}{" "}
                  {tr("Restore")}{" "}
                </button>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {editTarget && (
        <OrgEditModal
          org={editTarget}
          onClose={() => setEditTarget(null)}
          onSave={(data) => updateOrg(editTarget.id, data)}
        />
      )}
      {membersTarget && (
        <MembersModal
          org={membersTarget}
          onClose={() => setMembersTarget(null)}
        />
      )}
      {deleteTarget && (
        <ConfirmModal
          title={tr("Delete Organization")}
          message={
            <>
              {tr("Delete")}{" "}
              <span className="text-ink-primary font-medium">
                {deleteTarget.name}
              </span>
              {tr(
                "? It will be hidden from everyone, but you can restore it later from this page.",
              )}
            </>
          }
          confirmLabel={tr("Delete")}
          busy={busyId === deleteTarget.id}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={handleDelete}
        />
      )}
      {leaveTarget && (
        <ConfirmModal
          title={tr("Leave Organization")}
          message={
            <>
              {tr("Leave")}{" "}
              <span className="text-ink-primary font-medium">
                {leaveTarget.name}
              </span>
              {tr("? You'll lose access until someone invites you back.")}
            </>
          }
          confirmLabel={tr("Leave")}
          busy={busyId === leaveTarget.id}
          onCancel={() => setLeaveTarget(null)}
          onConfirm={handleLeave}
        />
      )}
    </div>
  )
}

function AppearanceSection() {
  useLocale()

  const theme = useSyncExternalStore(subscribeTheme, getTheme)
  const [preferences, updatePreferences] = useState(getAppearance)
  const { accent, density, monoFont } = preferences
  const change = (patch: Partial<typeof preferences>) => {
    const next = { ...preferences, ...patch }
    setAppearance(next)
    updatePreferences(next)
  }

  return (
    <div className="space-y-4">
      <SectionCard>
        <SectionHeader
          title={tr("Theme")}
          desc={tr("Visual appearance settings")}
        />
        <Row
          label={tr("Color scheme")}
          sub={tr("Switch between light and dark mode")}
        >
          <div className="flex flex-wrap gap-2">
            {(["light","dark"] as const).map(mode =>
              <button key={mode} aria-pressed={mode === theme} onClick={() => setTheme(mode)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-edge-default text-sm text-ink-secondary hover:bg-navy-700 aria-pressed:border-blue-400 aria-pressed:text-ink-link aria-pressed:bg-blue-500/10">
                {mode === "dark" ? <Moon size={16}/> : <Sun size={16}/>}
                {tr(mode === "dark" ? "Dark" : "Light")}
              </button>)}
          </div>
        </Row>
        <Row
          label={tr("Accent color")}
          sub={tr("Used for active states and buttons (this session only)")}
        >
          <div className="flex gap-2">
            {ACCENT_COLORS.map((c) => (
              <button
                key={c.value}
                onClick={() => change({accent: c.value})}
                aria-label={tr(c.name)} aria-pressed={accent === c.value}
                title={tr(c.name)}
                className="size-7 rounded-full border-2 flex items-center justify-center aria-pressed:ring-2 ring-edge-strong"
                style={{
                  backgroundColor: c.value,
                  borderColor: accent === c.value ? "#fff" : "transparent",
                }}
              >
                {accent === c.value && (
                  <Check size={10} className="text-white" />
                )}
              </button>
            ))}
          </div>
        </Row>
        <Row
          label={tr("Density")}
          sub={tr("Controls spacing of lists and tables (this session only)")}
        >
          <div className="flex rounded-lg overflow-hidden border border-edge-default">
            {(["comfortable", "compact"] as const).map((d) => (
              <button
                key={d}
                aria-pressed={density === d} onClick={() => change({density: d})}
                className={`px-3 py-1.5 text-xs transition-colors capitalize ${
                  density === d
                    ? "bg-blue-500 text-white"
                    : "bg-navy-700 text-ink-secondary hover:bg-navy-600"
                }`}
              >
                {tr(d)}
              </button>
            ))}
          </div>
        </Row>
        <Row
          label={tr("Monospace font for data")}
          sub={tr("IP addresses, serial numbers, keys (this session only)")}
        >
          <Toggle value={monoFont} onChange={value => change({ monoFont: value })} />
        </Row>
      </SectionCard>

      <SectionCard>
        <SectionHeader
          title={tr("Language & Region")}
          desc={tr("Choose your interface language")}
        />
        <Row label={tr("Language")}>
          <LanguageSwitcher />
        </Row>
        <Row label={tr("Date format")}>
          <span className="text-xs text-ink-muted">{tr("YYYY-MM-DD")}</span>
        </Row>
        <Row label={tr("Timezone")}>
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Globe size={12} /> {tr("Browser default")}{" "}
          </div>
        </Row>
      </SectionCard>
    </div>
  )
}

function SecuritySection() {
  useLocale()

  const { changePassword } = useAuth()

  const [currentPw, setCurrentPw] = useState("")

  const [newPw, setNewPw] = useState("")

  const [saving, setSaving] = useState(false)

  const [pwChanged, setPwChanged] = useState(false)

  const [error, setError] = useState<string | null>(null)

  const submitPasswordChange = async () => {
    if (!currentPw || newPw.length < 15 || saving) return
    setSaving(true)

    setError(null)

    try {
      await changePassword(currentPw, newPw)

      setCurrentPw("")

      setNewPw("")

      setPwChanged(true)

      setTimeout(() => setPwChanged(false), 3000)
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : tr("Failed to update password"),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-4">
      <SectionCard>
        <SectionHeader title={tr("Password")} />
        <div className="px-5 py-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">
                {tr("Current Password")}
              </label>
              <input aria-label={tr("Current Password")} autoComplete="current-password"
                type="password"
                value={currentPw}
                onChange={(e) => setCurrentPw(e.target.value)}
                placeholder={"••••••••"}
                className={inp()}
                disabled={saving}
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-secondary mb-1.5">
                {tr("New Password")}
              </label>
              <input aria-label={tr("New Password")} autoComplete="new-password"
                type="password"
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder={tr("At least 15 characters")}
                className={inp()}
                disabled={saving}
                minLength={15}
                maxLength={200}
              />
            </div>
          </div>
          {error && <p className="text-xs text-red-400">{error}</p>}
          <div className="flex items-center justify-between">
            {pwChanged && (
              <span className="flex items-center gap-1 text-xs text-green-400">
                <CheckCircle2 size={12} /> {tr("Password updated")}
              </span>
            )}
            <button
              onClick={submitPasswordChange}
              disabled={saving || !currentPw || newPw.length < 15}
              className="ml-auto flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-xs font-medium transition-all disabled:opacity-50"
            >
              {saving ? (
                <Loader2 size={11} className="animate-spin" />
              ) : (
                <Key size={11} />
              )}
              {saving ? tr("Updating…") : tr("Update Password")}
            </button>
          </div>
        </div>
      </SectionCard>

      <SectionCard>
        <SectionHeader
          title={tr("Additional Security")}
          desc={tr("Not yet available in this deployment")}
        />
        <Row
          label={tr("Two-factor authentication")}
          sub={tr("Not yet supported")}
        >
          <span className="text-[10px] font-mono text-ink-muted px-2 py-1 rounded bg-navy-700 border border-edge-subtle">
            {tr("Coming soon")}
          </span>
        </Row>
        <Row label={tr("IP allowlist")} sub={tr("Not yet supported")}>
          <span className="text-[10px] font-mono text-ink-muted px-2 py-1 rounded bg-navy-700 border border-edge-subtle">
            {tr("Coming soon")}
          </span>
        </Row>
      </SectionCard>
    </div>
  )
}

function NotificationsSection() {
  useLocale()
  const { currentOrg } = useApp()
  if (!currentOrg || !['Owner', 'Admin'].includes(currentOrg.role))
    return <SectionCard><SectionHeader title={tr('Notification Preferences')} desc={tr('Only an organization owner or administrator can manage email notifications.')} /></SectionCard>
  return <NotificationSettings key={currentOrg.id} organizationId={currentOrg.id} />
}

function AboutSection() {
  useLocale()
  const [version, setVersion] = useState<string>()
  useEffect(() => {
    let active = true
    versionApi.getCurrentVersion().then(value => { if (active) setVersion(value) }).catch(() => { if (active) setVersion('') })
    return () => { active = false }
  }, [])
  const [resetting, setResetting] = useState(false)

  const resetDemo = () => {
    if (
      !window.confirm(
        tr("Reset all demo data and restore the default accounts?"),
      )
    )
      return
    setResetting(true)
    resetDemoData()
    window.location.reload()
  }
  return (
    <div className="space-y-4">
      <SectionCard>
        <SectionHeader title={tr("Application")} />
        <div className="px-5 py-5 flex items-center gap-4">
          <img src={applicationLogo} alt="HexoraIT" className="h-14 w-14 shrink-0 object-contain" />
          <div>
            <p className="text-sm font-semibold text-ink-primary">
              HexoraIT
            </p>
            <p className="text-xs text-ink-muted">
              {tr("IT Documentation Platform")}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-edge-subtle px-5 py-4 text-xs">
          <span className="rounded-lg border border-edge-default bg-navy-700 px-3 py-2 text-ink-secondary">{tr('Current version')}: <span className="font-mono">{version === undefined ? tr('loading...') : version || tr('Unavailable')}</span></span>
          <a href="https://github.com/Lewan24/HexoraIT" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-lg border border-edge-default px-3 py-2 text-ink-secondary hover:text-blue-400">{tr('Project on GitHub')}<ExternalLink size={12} /></a>
          <a href="https://github.com/Lewan24" target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-ink-muted hover:text-blue-400">Lewan24<ExternalLink size={12} /></a>
        </div>
      </SectionCard>

      <SectionCard>
        <SectionHeader title={tr("Danger Zone")} />
        <div className="px-5 py-4 space-y-3">
          {config.appMode === "mock" && (
            <div className="flex items-center justify-between gap-4 p-3 rounded-lg border border-red-500/25 bg-red-500/5">
              <div>
                <p className="text-xs font-medium text-red-400 flex items-center gap-1.5">
                  <Trash2 size={12} /> {tr("Reset demo")}
                </p>
                <p className="text-[11px] text-ink-muted mt-0.5">
                  {tr(
                    "Delete browser data and restore the original demo workspace and accounts.",
                  )}
                </p>
              </div>
              <button
                onClick={resetDemo}
                disabled={resetting}
                className="shrink-0 px-3 py-1.5 rounded-lg border border-red-500/40 text-red-300 text-xs hover:bg-red-500/10 disabled:opacity-50"
              >
                {resetting ? tr("Resetting…") : tr("Reset")}
              </button>
            </div>
          )}
          <div className="flex items-center justify-between p-3 rounded-lg border border-orange-500/25 bg-orange-500/5">
            <div>
              <p className="text-xs font-medium text-orange-400 flex items-center gap-1.5">
                <AlertTriangle size={12} /> {tr("Export Data")}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {tr("Not yet available in this deployment")}
              </p>
            </div>
            <button
              disabled
              className="px-3 py-1.5 rounded-lg border border-orange-500/30 text-orange-400/50 text-xs cursor-not-allowed"
            >
              {tr("Export")}
            </button>
          </div>
          <div className="flex items-center justify-between p-3 rounded-lg border border-red-500/25 bg-red-500/5">
            <div>
              <p className="text-xs font-medium text-red-400 flex items-center gap-1.5">
                <LogOut size={12} /> {tr("Sign Out Everywhere")}
              </p>
              <p className="text-[11px] text-ink-muted mt-0.5">
                {tr("Not yet available in this deployment")}
              </p>
            </div>
            <button
              disabled
              className="px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400/50 text-xs cursor-not-allowed"
            >
              {tr("Sign out")}
            </button>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Settings ─────────────────────────────────────────────────────────────────

export default function Settings({
  navigate,
}: {
  navigate: NavigateWorkspace
}) {
  useLocale()

  const { user } = useAuth()

  const isClient = user?.systemRole === "Client"
  const { currentOrg, canRead, access } = useApp()
  const canTransfer = !!currentOrg && !currentOrg.isArchived && !isClient && canRead("data-transfer")
  const canViewActivity = !!currentOrg && !isClient && !!access?.canManageRoles
  const canCustomize = !!currentOrg && !currentOrg.isArchived && ["Owner", "Admin"].includes(currentOrg.role)

  const [section] = useWorkspaceParam("section")
  const [query, setQuery] = useState("")
  const allowed: Record<Section, boolean> = {
    profile: true, security: true, appearance: true, about: true,
    organizations: !isClient,
    customization: canCustomize && !isClient,
    notifications: canCustomize && !isClient,
    roles: canViewActivity && !currentOrg?.isArchived,
    activity: canViewActivity, "data-transfer": canTransfer,
  }
  const groups: { title: string; items: Section[] }[] = [
    { title: "My account", items: ["profile", "security", "appearance"] },
    { title: "Organization", items: ["organizations", "customization", "roles", "notifications", "activity", "data-transfer"] },
    { title: "Application", items: ["about"] },
  ]
  const visible = SECTIONS.filter(item => allowed[item.id])
  const activeSection = visible.find(item => item.id === section) ?? visible.find(item => item.id === "profile")!
  const active = activeSection.id
  const mobileSection = section === active
  const inOrganization = !["profile", "appearance", "security", "organizations", "about"].includes(active)
  const matches = visible.filter(item =>
    [tr(item.label), tr(item.desc), ...(item.id === "appearance" ? [tr("Language"), tr("Theme")] : [])]
      .join(" ").toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
  const content = () => {
    switch (active) {
      case "profile":
        return <ProfileSection />

      case "activity":
        return currentOrg && <OrganizationActivity key={currentOrg.id} organizationId={currentOrg.id} name={currentOrg.name} />

      case "data-transfer":
        return <OrganizationDataTransfer />

      case "customization":
        return <OrganizationCustomization embedded onArchived={() => navigate('home')} onExport={() => navigate('organization-documentation')} />

      case "roles":
        return <OrganizationRoles />

      case "organizations":
        return <OrganizationsSection navigate={navigate} />

      case "appearance":
        return <AppearanceSection />

      case "security":
        return <SecuritySection />

      case "notifications":
        return <NotificationsSection />

      case "about":
        return <AboutSection />
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1240px] min-w-0">
      <h1 className="workspace-title text-ink-primary mb-5">{tr("Settings")}</h1>
      <div className="grid items-start gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] xl:gap-9">
        <nav aria-label={tr("Settings")} className={`min-w-0 space-y-5 ${mobileSection ? "hidden" : ""} lg:block`}>
          <label className="flex gap-2 items-center bg-navy-800 border border-edge-default rounded-xl px-3 text-ink-muted focus-within:border-blue-400">
            <Search size={16} />
            <input type="search" value={query} onChange={e => setQuery(e.target.value)}
              placeholder={tr("Search settings")} aria-label={tr("Search settings")}
              className="h-10 min-w-0 w-full bg-transparent text-sm outline-none text-ink-primary placeholder:text-ink-muted"/>
          </label>
          {groups.map(group => {
            const items = group.items.flatMap(id => matches.filter(item => item.id === id))
            if (!items.length) return null
            return <div key={group.title}>
              <h2 className="px-3 mb-2 text-[11px] uppercase tracking-wider font-semibold text-ink-muted">{tr(group.title)}</h2>
              <div className="space-y-1">
                {items.map(item => <button key={item.id} aria-current={active === item.id ? "page" : undefined}
                  onClick={() => { setQuery(""); openWorkspacePanel("section", item.id) }}
                  className={`group flex items-center gap-3 rounded-xl w-full text-left px-3 py-3 text-sm transition-colors hover:bg-navy-700 ${active === item.id ? "lg:bg-blue-500/10 lg:text-ink-link lg:font-semibold" : "text-ink-secondary hover:text-ink-primary"}`}>
                  <span className="shrink-0" aria-hidden="true">{item.icon}</span>
                  <span className="flex-1">{tr(item.label)}<span className="block lg:hidden text-xs text-ink-muted mt-1">{tr(item.desc)}</span></span>
                  <ChevronRight size={15} className={active === item.id ? "" : "text-ink-muted lg:opacity-0 group-hover:opacity-100"}/>
                </button>)}
              </div>
            </div>
          })}
          {!matches.length && <p role="status" className="text-sm px-3 text-ink-secondary">{tr("No matching settings")}</p>}
        </nav>
        <div className={`min-w-0 ${!mobileSection ? "hidden" : ""} lg:block`}>
          <div className="lg:hidden mb-4"><button onClick={() => closeWorkspacePanel("section")} className="audit-button">{tr("← Back to settings")}</button></div>
          <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight text-ink-primary">{tr(activeSection.label)}</h2>
              <p className="text-sm text-ink-secondary mt-1">{tr(activeSection.desc)}</p>
            </div>
            {inOrganization && currentOrg && <span className="inline-flex gap-2 items-center text-xs text-ink-secondary max-w-full"><Building2 size={15}/><span className="truncate">{currentOrg.name}</span></span>}
          </header>
          {content()}
        </div>
      </div>
    </div>
  )
}
