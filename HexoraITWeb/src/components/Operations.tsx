import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { ArrowLeft, FileText, Plus, Search, X } from "lucide-react"
import { tr, useLocale, locale } from "../i18n"
import { useApp } from "../context/useApp"
import { useAuth } from "../context/useAuth"
import {
  operationsApi,
  type OperationDetail,
  type OperationInput,
  type OperationList,
  type OperationTemplate,
  type OperationSettings,
  type OperationMember,
  type OperationResourceView,
} from "../api/operations"
import {
  validateOperationForm,
  type OperationSchema,
  type OperationValues,
  operationDefaults,
  compatibleOperationValues,
  type OperationTemplateOption,
} from "../lib/operationForm"
import OperationForm, {
  operationButtonClass as button,
  operationInputClass as input,
} from "./OperationForm"
import OperationPolicyEditor, {
  OperationTemplateLibrary,
} from "./OperationAdministration"

import OperationTemplatePicker from "./OperationTemplatePicker"
import { contextItem } from "./ui/contextItems"
import ContextCommand from "./ui/ContextCommand"
import DocumentPreviewModal from "./DocumentPreviewModal"

function errorText(error: unknown) {
  return tr(error instanceof Error ? error.message : "Unable to load records.")
}
function displayDate(date: string) {
  return new Date(date).toLocaleString(locale())
}

type ContextDraft = { organizationId: string; resources: OperationResourceView[]; request: number }

export default function Operations({ assetId, draft }: { assetId?: string; draft?: ContextDraft }) {
  useLocale()
  const { currentOrg, canRead } = useApp()
  if (!currentOrg || !canRead("operations"))
    return <p className="p-6 text-ink-muted">{tr("Access forbidden")}</p>
  const requested = draft?.organizationId === currentOrg.id ? draft : undefined
  return (
    <OperationWorkspace
      key={`${currentOrg.id}:${assetId ?? ""}:${requested?.request ?? ""}`}
      organizationId={currentOrg.id}
      assetId={assetId}
      draft={requested}
    />
  )
}

function OperationWorkspace({
  organizationId: org,
  assetId,
  draft,
}: {
  organizationId: string
  assetId?: string
  draft?: ContextDraft
}) {
  const { i18n } = useLocale()
  const { canWrite } = useApp()
  const { user } = useAuth()
  const [selectedParam] = useWorkspaceParam('operation')
  const selected = selectedParam ?? undefined
  const setSelected = (id?: string) => {
    if (id) openWorkspacePanel('operation', id)
    else if (selected) closeWorkspacePanel('operation')
  }
  const [draftResources, setDraftResources] = useState(draft?.resources)
  const [creating, setCreating] = useState<OperationTemplate | true | undefined>(draft ? true : undefined)
  const [templates, setTemplates] = useState<OperationTemplate[]>([])
  const [settings, setSettings] = useState<OperationSettings>()
  const choices = useMemo(() => templates.filter((template, index, all) =>
    template.active !== false && all.findIndex(other => other.key === template.key) === index)
    .map(template => ({ template, schema: JSON.parse(template.schemaJson) as OperationSchema })),
  [templates])
  const basicTemplate = choices.find(option => option.template.key === "BASIC")?.template
  const newTemplate = creating === true ? basicTemplate : creating
  const [list, setList] = useState<OperationList>()
  const [search, setSearch] = useState("")
  const [status, setStatus] = useState("")
  const [risk, setRisk] = useState("")
  const [type, setType] = useState("")
  const [sort, setSort] = useState("modified")
  const [operationTab, setOperationTab] = useWorkspaceParam('operationTab')
  const section = operationTab && ['mine', 'approvals', 'templates', 'policy'].includes(operationTab) ? operationTab : 'register'
  const setSection = (next: string) => setOperationTab(next === 'register' ? null : next)
  const [page, setPage] = useState(1)
  const [refresh, setRefresh] = useState(0)
  const [error, setError] = useState("")
  const [loading, setLoading] = useState(true)
  const [preview, setPreview] = useState<{ id: string; number: string }>()
  const pdfLanguage = i18n.language === "en" ? "en" : "pl"
  const loadPdf = useCallback((id: string) => operationsApi.pdf(org, id, pdfLanguage), [org, pdfLanguage])
  useEffect(() => {
    let active = true
    Promise.all([operationsApi.templates(org), operationsApi.settings(org)])
      .then(([data, configuration]) => {
        if (active) {
          setTemplates(data)
          setSettings(configuration)
        }
      })
      .catch((e) => {
        if (active) setError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [org, refresh])
  useEffect(() => {
    let active = true
    const timer = setTimeout(() => {
      setLoading(true)
      setError("")
      operationsApi
        .list(org, {
          search,
          status: section === "approvals" ? "" : status,
          ...(section === "approvals" ? { pendingApprovals: "true" } : {}),
          risk,
          type,
          sort,
          ...(section === "mine" && user ? { requester: user.id } : {}),
          ...(assetId ? { assetId } : {}),
          page: String(page),
          pageSize: "25",
        })
        .then((data) => {
          if (active) setList(data)
        })
        .catch((e) => {
          if (active) {
            setError(errorText(e))
            setList(undefined)
          }
        })
        .finally(() => {
          if (active) setLoading(false)
        })
    }, 200)
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [
    org,
    search,
    status,
    risk,
    type,
    sort,
    section,
    page,
    assetId,
    user,
    refresh,
  ])
  const back = () => {
    setDraftResources(undefined)
    setSelected(undefined)
    setCreating(undefined)
    setRefresh((n) => n + 1)
  }
  const Heading = assetId ? 'h2' : 'h1'
  if (selected || (newTemplate && canWrite("operations")))
    return (
      <OperationEditor
        key={selected ?? newTemplate?.id}
        org={org}
        id={selected}
        template={newTemplate}
        choices={choices}
        canRecordDirectly={settings?.canRecordDirectly ?? false}
        related={selected ? undefined : draftResources}
        assetId={assetId}
        onBack={back}
        onCreated={(id) => {
          setCreating(undefined)
          setDraftResources(undefined)
          setSelected(id)
        }}
      />
    )
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Heading className="workspace-title">
            {assetId ? tr("Related Changes") : tr("IT Operations & Changes")}
          </Heading>
          <p className="mt-1 text-xs text-ink-muted">
            {tr("Changes, operational records and security evidence")}
          </p>
        </div>
        {canWrite("operations") && (
          <button type="button" disabled={!basicTemplate} onClick={() => { setDraftResources(undefined); setCreating(true) }}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-500 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-400 disabled:opacity-50">
            <Plus size={16} aria-hidden="true" />{tr("Add document")}
          </button>
        )}
      </div>
      <nav
        aria-label={tr("IT Operations & Changes")}
        className="flex flex-wrap gap-2 rounded-xl border border-edge-subtle bg-navy-800 p-2"
      >
        {([
          ["register", "Change Register"],
          ["mine", "My Documents"],
          ["approvals", "Pending Approvals"],
          ["templates", "Document Templates"],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            className={`${button} ${
              section === key ? "border-blue-500 text-blue-400" : ""
            }`}
            aria-current={section === key ? "page" : undefined}
            onClick={() => {
              setSection(key)
              setPage(1)
            }}
          >
            {tr(label)}
          </button>
        ))}
      </nav>
      {settings?.canManage && (
        <button
          className={`${button} ${
            section === "policy" ? "border-blue-500 text-blue-400" : ""
          }`}
          onClick={() => setSection("policy")}
        >
          {tr("Organization operations policy")}
        </button>
      )}
      {error && (
        <p
          role="alert"
          className="rounded-lg border border-red-500/30 p-3 text-sm text-red-400"
        >
          {error}
        </p>
      )}
      {section === "templates" ? (
        <OperationTemplateLibrary
          org={org}
          templates={templates}
          canManage={settings?.canManage ?? false}
          onChanged={() => setRefresh((n) => n + 1)}
          onCreate={canWrite("operations") ? template => { setDraftResources(undefined); setCreating(template) } : undefined}
        />
      ) : section === "policy" && settings?.canManage ? (
        <OperationPolicyEditor
          org={org}
          initial={settings.policy}
          onSaved={(policy) => setSettings((s) => (s ? { ...s, policy } : s))}
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-xs text-ink-secondary">
              <span className="mb-1 flex items-center gap-1">
                <Search size={12} aria-hidden="true" />
                {tr("Search")}
              </span>
              <input
                className={input}
                type="search"
                value={search}
                maxLength={200}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
              />
            </label>
            <label className="text-xs text-ink-secondary">
              {tr("Status")}
              <select
                className={`${input} mt-1`}
                disabled={section === "approvals"}
                value={section === "approvals" ? "" : status}
                onChange={(e) => {
                  setStatus(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">{tr("All")}</option>
                {[
                  "Draft",
                  "Submitted",
                  "Under Review",
                  "Awaiting Approval",
                  "Approved",
                  "Scheduled",
                  "In Progress",
                  "Verification",
                  "Completed",
                  "Closed",
                  "Rejected",
                  "Cancelled",
                  "Failed",
                  "Rolled Back",
                  "Archived",
                ].map((s) => (
                  <option key={s} value={s}>
                    {tr(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-secondary">
              {tr("Risk")}
              <select
                className={`${input} mt-1`}
                value={risk}
                onChange={(e) => {
                  setRisk(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">{tr("All")}</option>
                {["Low", "Medium", "High"].map((s) => (
                  <option key={s} value={s}>
                    {tr(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-secondary">
              {tr("Change type")}
              <select
                className={`${input} mt-1`}
                value={type}
                onChange={(e) => {
                  setType(e.target.value)
                  setPage(1)
                }}
              >
                <option value="">{tr("All")}</option>
                {["Standard", "Normal", "Emergency"].map((s) => (
                  <option key={s} value={s}>
                    {tr(s)}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-ink-secondary">
              {tr("Sort by")}
              <select
                className={`${input} mt-1`}
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value)
                  setPage(1)
                }}
              >
                <option value="modified">{tr("Last modified")}</option>
                <option value="number">{tr("Number")}</option>
                <option value="title">{tr("Title")}</option>
              </select>
            </label>
          </div>
          <div
            aria-busy={loading}
            className="overflow-x-auto rounded-xl border border-edge-subtle bg-navy-800"
          >
            <table className="w-full text-left text-sm">
              <thead className="bg-navy-700 text-xs text-ink-muted">
                <tr>
                  {["Number", "Title", "Status", "Risk", "Last modified"].map(
                    (t) => (
                      <th key={t} scope="col" className="px-4 py-3">
                        {tr(t)}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-edge-subtle">
                {list?.items.map((r) => (
                  <tr key={r.id} {...contextItem("operations", r.id, r.title)} className="text-ink-secondary">
                    <td className="px-4 py-3 font-mono text-xs">{r.number}</td>
                    <td className="px-4 py-3">
                      <button
                        className="text-left text-blue-400 underline-offset-4 hover:underline focus-visible:underline"
                        data-context-action={tr("Open document")}
                        onClick={() => setSelected(r.id)}
                      >
                        {r.title}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-xs">{tr(r.status)}</td>
                    <td className="px-4 py-3 text-xs">{tr(r.risk)}</td>
                    <td className="px-4 py-3 text-xs">
                      {displayDate(r.modifiedAt)}
                      <ContextCommand label={tr("Preview document (PDF)")} run={() => setPreview(r)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!list?.items.length && (
              <p
                role="status"
                className="p-8 text-center text-sm text-ink-muted"
              >
                {loading ? tr("loading...") : tr("No records found.")}
              </p>
            )}
          </div>
          <div className="flex items-center justify-between gap-3 text-xs text-ink-muted">
            <span>
              {tr("Records")}: {list?.total ?? 0} · {tr("Page")} {page}
            </span>
            <div className="flex gap-2">
              <button
                className={button}
                disabled={page === 1 || loading}
                onClick={() => setPage((p) => p - 1)}
              >
                {tr("Previous")}
              </button>
              <button
                className={button}
                disabled={!list || page * 25 >= list.total || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                {tr("Next")}
              </button>
            </div>
          </div>
        </>
      )}
      {preview && <DocumentPreviewModal key={preview.id} doc={{ name: `${preview.number}.pdf`, mimeType: "application/pdf" }}
        entityId={preview.id} downloadFn={loadPdf} onClose={() => setPreview(undefined)} />}
    </div>
  )
}

function OperationEditor({
  org,
  id,
  template,
  choices,
  canRecordDirectly,
  related,
  assetId,
  onBack,
  onCreated,
}: {
  org: string
  id?: string
  template?: OperationTemplate
  choices: OperationTemplateOption<OperationTemplate>[]
  canRecordDirectly: boolean
  related?: OperationResourceView[]
  assetId?: string
  onBack: () => void
  onCreated: (id: string) => void
}) {
  const { i18n } = useLocale()
  const { assets, canWrite } = useApp()
  const [resources, setResources] = useState(related ?? [])
  const templateValues = useRef(new Map<string, OperationValues>())
  const [detail, setDetail] = useState<OperationDetail>()
  const [schema, setSchema] = useState<OperationSchema | undefined>(() =>
    template ? JSON.parse(template.schemaJson) as OperationSchema : undefined,
  )
  const [form, setForm] = useState<OperationInput>(() => ({
    templateVersionId: template?.id ?? "",
    title: "",
    description: "",
    values: operationDefaults(schema?.fields ?? []),
    risk: "Medium",
    priority: "Medium",
    changeType: "Normal",
    assetId: assetId ?? related?.find(resource => resource.resource === "assets")?.id ?? null,
    relatedResources: related?.map(({ resource, id }) => ({ resource, id })),
    plannedStart: null,
    plannedEnd: null,
  }))
  const [members, setMembers] = useState<OperationMember[]>([])
  const [dirty, setDirty] = useState(false)
  const [correcting, setCorrecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [target, setTarget] = useState("")
  const [reason, setReason] = useState("")
  const [exceptionReason, setExceptionReason] = useState("")
  const [snapshot, setSnapshot] = useState<Record<string, unknown>>()
  const [reload, setReload] = useState(0)
  useEffect(() => {
    let active = true
    operationsApi
      .members(org)
      .then((data) => {
        if (active) setMembers(data)
      })
      .catch((e) => {
        if (active) setError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [org])
  useEffect(() => {
    if (!id) return
    let active = true
    operationsApi
      .detail(org, id)
      .then((d) => {
        if (!active) return
        setDetail(d)
        setSchema(d.schema)
        setResources(d.relatedResources ?? [])
        templateValues.current.clear()
        setForm({ ...d.record, values: d.values,
          relatedResources: d.relatedResources?.map(({ resource, id }) => ({ resource, id })) })
        setDirty(false)
        setCorrecting(false)
        setError("")
        setTarget("")
        setReason("")
        setExceptionReason("")
        setErrors({})
      })
      .catch((e) => {
        if (active) setError(errorText(e))
      })
    return () => {
      active = false
    }
  }, [org, id, reload])
  useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ""
    }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [dirty])
  const editable = !id ? canWrite("operations") : detail?.canEdit || (detail?.canCorrect && correcting)
  const draftEditable = editable && !correcting
  const basic = schema?.key === "BASIC"
  const update = (patch: Partial<OperationInput>) => {
    setForm((f) => ({ ...f, ...patch }))
    setDirty(true)
    setErrors({})
  }
  const changeTemplate = ({ template: next, schema: nextSchema }: OperationTemplateOption<OperationTemplate>) => {
    if (!schema || next.id === form.templateVersionId) return true
    const values = templateValues.current.get(next.id) ?? compatibleOperationValues(schema, nextSchema, form.values)
    let description = form.description
    if (schema.key === "BASIC" && nextSchema.key !== "BASIC") {
      const fragments = [form.values.content, form.values.evidence === values.evidence ? undefined : form.values.evidence]
      for (const fragment of fragments) {
        if (typeof fragment === "string" && fragment.trim() && !description.includes(fragment))
          description = [description, fragment].filter(Boolean).join("\n\n")
      }
    }
    if (description.length > 10000) {
      setError(tr("The basic content and description exceed 10,000 characters together. Shorten the description before changing the template."))
      return false
    }
    templateValues.current.set(form.templateVersionId, form.values)
    setSchema(nextSchema)
    setError("")
    update({ templateVersionId: next.id, description, values,
      ...(nextSchema.kind === "Record" && form.statusOnSave === "In Progress" ? { statusOnSave: undefined } : {}) })
    return true
  }
  const removeResource = (resource: OperationResourceView) => {
    const remaining = resources.filter(item => item.resource !== resource.resource || item.id !== resource.id)
    setResources(remaining)
    update({
      relatedResources: remaining.map(({ resource, id }) => ({ resource, id })),
      ...(resource.resource === "assets" && resource.id === form.assetId ? { assetId: null } : {}),
    })
  }
  async function save() {
    if (!schema || busy || !editable) return
    if (correcting && (!form.correctionSummary?.trim() || !form.correctionReason?.trim())) return
    if (form.statusOnSave && form.statusOnSave !== "Submitted" && !form.statusNotes?.trim()) return
    const complete = !!form.statusOnSave || (correcting && detail?.record.status !== "Cancelled")
    const validation = validateOperationForm(schema, form.values, complete)
    if (!form.title.trim()) validation.title = "Required"
    setErrors(validation)
    if (Object.keys(validation).length) {
      if (complete) setError(tr("Complete the required fields before saving."))
      return
    }
    setBusy(true)
    setError("")
    try {
      if (id) {
        await operationsApi.save(org, id, form)
        setReload((n) => n + 1)
      } else {
        const created = await operationsApi.create(org, form)
        setDirty(false)
        onCreated(created.id)
      }
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  async function transition() {
    if (!detail || !schema || !id || !target) return
    if (target === "Submitted") {
      const validation = validateOperationForm(schema, form.values, true)
      setErrors(validation)
      if (Object.keys(validation).length) {
        setError(tr("Complete the required fields before submission."))
        return
      }
    }
    setBusy(true)
    setError("")
    try {
      await operationsApi.transition(
        org,
        id,
        detail.record.revisionToken,
        target,
        reason,
        exceptionReason,
      )
      setReload((n) => n + 1)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  async function exportPdf() {
    if (!id || !detail) return
    setBusy(true)
    setError("")
    try {
      const blob = await operationsApi.pdf(
        org,
        id,
        i18n.language === "en" ? "en" : "pl",
      )
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = `${detail.record.number}.pdf`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }
  if (!schema)
    return (
      <div className="p-6">
        <button className={button} onClick={onBack}>
          {tr("Back")}
        </button>
        <p
          role={error ? "alert" : "status"}
          className="mt-4 text-ink-secondary"
        >
          {error || tr("loading...")}
        </p>
      </div>
    )
  const localDate = (v: string | null | undefined) =>
    v
      ? new Date(
          new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000,
        )
          .toISOString()
          .slice(0, 16)
      : ""
  const originalTemplate = detail?.template ?? template
  const templateChoices = originalTemplate && !choices.some(option => option.template.id === originalTemplate.id)
    ? [{ template: originalTemplate, schema: JSON.parse(originalTemplate.schemaJson) as OperationSchema }, ...choices]
    : choices
  const version = templateChoices.find(option => option.template.id === form.templateVersionId)?.template.version ?? originalTemplate?.version
  const Heading = assetId ? 'h2' : 'h1'
  return (
    <div className="space-y-5" aria-busy={busy}>
      <button
        className={`${button} flex items-center gap-2`}
        disabled={busy}
        onClick={() => {
          if (!dirty || window.confirm(tr("Discard unsaved changes?"))) onBack()
        }}
      >
        <ArrowLeft size={14} aria-hidden="true" />
        {tr("Back to register")}
      </button>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-xs text-ink-muted">
            {detail?.record.number ?? tr("New record")} · {schema.key} · v
            {version}
          </p>
          <Heading className="workspace-title mt-1">
            {i18n.language === "en" ? schema.name.en : schema.name.pl}
          </Heading>
          <p className="mt-1 text-xs text-ink-muted">
            {tr(detail?.record.status ?? "Draft")}
          </p>
        </div>
        {detail && <div className="flex flex-wrap gap-2">
          <button className={button} disabled={busy} onClick={exportPdf}>
            {tr("Export PDF")}
          </button>
          {detail.canCorrect && !correcting && (
            <button className={button} disabled={busy} onClick={() => setCorrecting(true)}>{tr("Correct document")}</button>
          )}
        </div>}
      </header>
      <p className="text-sm text-ink-secondary">
        {i18n.language === "en" ? schema.description.en : schema.description.pl}
      </p>
      {draftEditable && (!id || detail?.template.key === "BASIC") && (
        <OperationTemplatePicker options={templateChoices} current={form.templateVersionId} disabled={busy} onSelect={changeTemplate} />
      )}
      {resources.length > 0 && (
        <section className="rounded-xl border border-edge-subtle bg-navy-800 p-4">
          <h2 className="mb-2 text-xs font-medium text-ink-secondary">{tr("Related items")}</h2>
          <ul className="flex flex-wrap gap-2">
            {resources.map(resource => <li key={`${resource.resource}/${resource.id}`}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-edge-default bg-navy-700 px-2 py-1 text-xs text-ink-primary">
              <span className="break-words">{resource.name || resource.id}</span>
              {editable && <button type="button" disabled={busy} onClick={() => removeResource(resource)} className="text-ink-muted hover:text-red-400"
                aria-label={tr("Remove link to {{name}}", { name: resource.name || resource.id })}><X size={12} /></button>}
            </li>)}
          </ul>
        </section>
      )}
      <p className="text-xs text-ink-muted">
        {tr(
          "Do not enter secrets. Store them in Passwords and reference the record.",
        )}
      </p>
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/30 p-3 text-sm text-red-400"
        >
          {error}
          {id && (
            <button
              className={`${button} ml-3`}
              disabled={busy}
              onClick={() => {
                if (!dirty || window.confirm(tr("Discard unsaved changes?")))
                  setReload((n) => n + 1)
              }}
            >
              {tr("Reload")}
            </button>
          )}
        </div>
      )}
      <form
        className="space-y-5 rounded-xl border border-edge-subtle bg-navy-800 p-4 sm:p-6"
        onSubmit={(e) => {
          e.preventDefault()
          void save()
        }}
        noValidate
      >
        <fieldset
          disabled={!editable || busy}
          className="grid min-w-0 gap-4 sm:grid-cols-2"
        >
          <label className="col-span-full text-xs text-ink-secondary">
            {tr("Title")} *
            <input
              className={`${input} mt-1`}
              value={form.title}
              required
              maxLength={200}
              aria-invalid={!!errors.title}
              aria-describedby={
                errors.title ? "operation-title-error" : undefined
              }
              onChange={(e) => update({ title: e.target.value })}
            />
            {errors.title && (
              <span
                id="operation-title-error"
                role="alert"
                className="text-red-400"
              >
                {tr(errors.title)}
              </span>
            )}
          </label>
          <label className="col-span-full text-xs text-ink-secondary">
            {tr("Description")}
            <textarea
              className={`${input} mt-1`}
              value={form.description}
              maxLength={10000}
              rows={3}
              onChange={(e) => update({ description: e.target.value })}
            />
          </label>
          {!basic && (["changeType", "risk", "priority"] as const).map((key) => (
            <label key={key} className="text-xs text-ink-secondary">
              {tr(
                key === "changeType"
                  ? "Change type"
                  : key === "risk"
                    ? "Risk"
                    : "Priority",
              )}
              <select
                className={`${input} mt-1`}
                disabled={correcting}
                value={form[key]}
                onChange={(e) => update({ [key]: e.target.value })}
              >
                {(key === "changeType"
                  ? ["Standard", "Normal", "Emergency"]
                  : ["Low", "Medium", "High"]
                ).map((value) => (
                  <option key={value} value={value}>
                    {tr(value)}
                  </option>
                ))}
              </select>
            </label>
          ))}
          {!basic && (["implementerId", "ownerId"] as const).map((key) => (
            <label key={key} className="text-xs text-ink-secondary">
              {tr(
                key === "implementerId" ? "Implementer" : "Responsible owner",
              )}
              <select
                className={`${input} mt-1`}
                disabled={correcting}
                value={form[key] ?? ""}
                onChange={(e) => update({ [key]: e.target.value || undefined })}
              >
                <option value="">{tr("Requester (default)")}</option>
                {form[key] && !members.some((m) => m.id === form[key]) && (
                  <option value={form[key]}>{form[key]}</option>
                )}
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
          <label className="text-xs text-ink-secondary">
            {tr("Related asset")}
            <select
              className={`${input} mt-1`}
              value={form.assetId ?? ""}
              onChange={(e) => update({ assetId: e.target.value || null })}
            >
              <option value="">{tr("None")}</option>
              {form.assetId && !assets.some((a) => a.id === form.assetId) && (
                <option value={form.assetId}>{form.assetId}</option>
              )}
              {assets.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          {!basic && (["plannedStart", "plannedEnd"] as const).map((key) => (
            <label key={key} className="text-xs text-ink-secondary">
              {tr(key === "plannedStart" ? "Planned start" : "Planned end")}
              <input
                className={`${input} mt-1`}
                type="datetime-local"
                value={localDate(form[key])}
                onChange={(e) =>
                  update({
                    [key]: e.target.value
                      ? new Date(e.target.value).toISOString()
                      : null,
                  })
                }
              />
            </label>
          ))}
          {(correcting || form.statusOnSave === "In Progress" || form.statusOnSave === "Completed" || !!form.actualStart || !!form.actualEnd) &&
            (["actualStart", "actualEnd"] as const).map(key => (
              <label key={key} className="text-xs text-ink-secondary">
                {tr(key === "actualStart" ? "Actual start" : "Actual end")}
                <input className={`${input} mt-1`} type="datetime-local" value={localDate(form[key])}
                  onChange={event => update({ [key]: event.target.value ? new Date(event.target.value).toISOString() : null })} />
              </label>
            ))}
        </fieldset>
        <OperationForm
          fields={schema.fields}
          values={form.values}
          onChange={(values: OperationValues) => update({ values })}
          errors={errors}
          disabled={!editable || busy}
        />
        {draftEditable && <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          <label className="text-xs text-ink-secondary">
            {tr("Status on save")}
            <select className={`${input} mt-1`} value={form.statusOnSave ?? ""}
              onChange={event => update({ statusOnSave: event.target.value || undefined, statusNotes: undefined })}>
              <option value="">{tr("Draft")}</option>
              <option value="Submitted">{tr("Submit to workflow")}</option>
              {canRecordDirectly && <>
                <option value="Approved">{tr("Approved")}</option>
                {schema.kind !== "Record" && <option value="In Progress">{tr("In Progress")}</option>}
                <option value="Completed">{tr("Completed")}</option>
              </>}
            </select>
          </label>
          {form.statusOnSave && <label className="text-xs text-ink-secondary">
            {tr("Decision / execution / verification notes")}{form.statusOnSave !== "Submitted" && " *"}
            <textarea className={`${input} mt-1`} rows={2} maxLength={4000} value={form.statusNotes ?? ""}
              onChange={event => update({ statusNotes: event.target.value })} />
          </label>}
        </fieldset>}
        {correcting && <fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
          {(["correctionSummary", "correctionReason"] as const).map(key => (
            <label key={key} className="text-xs text-ink-secondary">
              {tr(key === "correctionSummary" ? "What was corrected" : "Why it was corrected")} *
              <textarea className={`${input} mt-1`} rows={3} maxLength={4000} value={form[key] ?? ""}
                onChange={event => update({ [key]: event.target.value })} />
            </label>
          ))}
        </fieldset>}
        {editable && (
          <div className="flex flex-wrap items-center gap-3 border-t border-edge-subtle pt-4">
            <button
              type="submit"
              className={`${button} border-blue-500/40 bg-blue-500/10 text-blue-400`}
              disabled={busy || (!dirty && !!id) ||
                (correcting && (!form.correctionSummary?.trim() || !form.correctionReason?.trim())) ||
                (!!form.statusOnSave && form.statusOnSave !== "Submitted" && !form.statusNotes?.trim())}
            >
              {tr(correcting ? "Save correction" : form.statusOnSave === "Submitted" ? "Save and submit" : form.statusOnSave ? "Save with selected status" : "Save draft")}
            </button>
            {correcting && <button type="button" className={button} disabled={busy} onClick={() => {
              if (!dirty || window.confirm(tr("Discard unsaved changes?"))) {
                if (dirty) setReload(n => n + 1)
                else setCorrecting(false)
              }
            }}>{tr("Cancel")}</button>}
            <span role="status" className="text-xs text-ink-muted">
              {dirty ? tr("Unsaved changes") : detail ? tr("Saved") : ""}
            </span>
          </div>
        )}
      </form>
      {detail && !correcting && detail.allowedTransitions.length > 0 && (
        <section className="space-y-3 rounded-xl border border-edge-subtle bg-navy-800 p-5">
          <h2 className="text-sm font-semibold text-ink-primary">
            {tr("Workflow action")}
          </h2>
          <label className="block text-xs text-ink-secondary">
            {tr("Action")}
            <select
              className={`${input} mt-1`}
              value={target}
              disabled={busy}
              onChange={(e) => setTarget(e.target.value)}
            >
              <option value="">{tr("Select")}</option>
              {detail.allowedTransitions.map((t) => (
                <option key={t} value={t}>
                  {tr(t)}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-xs text-ink-secondary">
            {tr("Decision / execution / verification notes")}
            <textarea
              className={`${input} mt-1`}
              rows={3}
              maxLength={4000}
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {detail.canPolicyException && (
            <label className="block text-xs text-ink-secondary">
              {tr("Policy exception reason (optional)")}
              <textarea
                className={`${input} mt-1`}
                rows={2}
                maxLength={4000}
                value={exceptionReason}
                disabled={busy}
                onChange={(e) => setExceptionReason(e.target.value)}
              />
            </label>
          )}
          <button
            className={button}
            disabled={busy || dirty || !target}
            onClick={transition}
          >
            {tr("Apply action")}
          </button>
          {dirty && (
            <p className="text-xs text-ink-muted">
              {tr("Save draft before applying a workflow action.")}
            </p>
          )}
        </section>
      )}
      {detail && (
        <section className="rounded-xl border border-edge-subtle bg-navy-800 p-5">
          <h2 className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink-primary">
            <FileText size={15} aria-hidden="true" />
            {tr("Activity and revisions")}
          </h2>
          <ol className="space-y-3">
            {detail.activity.map((a) => (
              <li key={a.id} className="text-xs text-ink-secondary">
                <strong>{tr(a.eventType)}</strong> · {displayDate(a.occurredAt)}
                <p className="mt-1 break-all font-mono text-[11px] text-ink-muted">
                  {a.actorId} · {tr(a.fromStatus)} → {tr(a.toStatus)}
                </p>
              </li>
            ))}
          </ol>
          <details className="mt-5 text-xs text-ink-secondary">
            <summary className="cursor-pointer">
              {tr("Revision history")}
            </summary>
            <ul className="mt-3 space-y-2">
              {detail.revisions.map((r) => (
                <li key={r.id}>
                  <button
                    className={button}
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        const v = await operationsApi.revision(
                          org,
                          detail.record.id,
                          r.id,
                        )
                        setSnapshot(JSON.parse(v.snapshotJson))
                      } catch (e) {
                        setError(errorText(e))
                      } finally {
                        setBusy(false)
                      }
                    }}
                  >
                    {displayDate(r.createdAt)} · {r.revisionToken.slice(0, 8)}
                  </button>
                </li>
              ))}
            </ul>
            {snapshot && <div className="mt-4 space-y-3">
              {(["CorrectionSummary", "CorrectionReason", "Reason"] as const).map(key =>
                typeof snapshot[key] === "string" && snapshot[key] && <div key={key}>
                  <strong>{tr(key === "CorrectionSummary" ? "What was corrected" : key === "CorrectionReason" ? "Why it was corrected" : "Decision / execution / verification notes")}</strong>
                  <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{snapshot[key]}</p>
                </div>)}
              <pre className="max-h-96 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-navy-900 p-3">
                {JSON.stringify(snapshot, null, 2)}
              </pre>
            </div>}
          </details>
        </section>
      )}
      <p className="text-xs text-ink-muted">
        {schema.controls.join(" · ")}
        <br />
        {tr(
          "Control references support evidence collection; they do not certify compliance.",
        )}
      </p>
    </div>
  )
}
import { closeWorkspacePanel, openWorkspacePanel, useWorkspaceParam } from '../lib/workspaceHistory'
