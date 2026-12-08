import React, { useCallback, useEffect, useMemo, useState } from 'react'
import ReactFlow, { Background, Controls, MiniMap, type Edge, type Node } from '@xyflow/react'
import {
  Activity, AlertCircle, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Bot,
  BadgeCheck, BookOpen, Boxes, BriefcaseBusiness, CalendarClock, Check, CheckCheck,
  CheckCircle2, ChevronDown, ChevronRight, CircleHelp, ClipboardCheck, ClipboardCopy,
  Clock3, Command, Copy, Download, ExternalLink, FileCheck2, FileClock, FileQuestion, FileText,
  Filter, GitBranch, GitCommitHorizontal, GitCompareArrows, Info, Layers3, Lightbulb,
  ListChecks, LockKeyhole, MoreHorizontal, Network, PanelLeftClose, Plus, RefreshCw,
  RotateCcw, Search, Send, Settings2, ShieldAlert, ShieldCheck, SlidersHorizontal,
  Sparkles, Target, Trash2, UserRound, Users, WandSparkles, X, Zap,
} from 'lucide-react'
import { api } from './api'
import ScopeSimulationVisual from './ScopeSimulationVisual'
import type {
  ActivityItem, BriefSection, GateStatus, ProjectListItem, ProjectState, QueueQuestion,
  Requirement, ReadinessData, ResponseRecord, Scenario, VersionRecord,
} from './types'


type Page = 'workspace' | 'requirements' | 'premortem' | 'agent' | 'clarification' | 'assurance' | 'settings'
type Persona = 'Freelancer' | 'Agency' | 'Project lead' | 'Client'

const navItems: { id: Page; label: string; icon: typeof BriefcaseBusiness; section?: string; hint?: string }[] = [
  { id: 'workspace', label: 'Project workspace', icon: BriefcaseBusiness, section: 'Workspace' },
  { id: 'requirements', label: 'Requirement intelligence', icon: FileCheck2, section: 'Project tools' },
  { id: 'premortem', label: 'AI pre mortem lab', icon: ShieldAlert, hint: 'Flagship' },
  { id: 'agent', label: 'Agent studio', icon: Bot, hint: 'LangGraph' },
  { id: 'clarification', label: 'Clarification centre', icon: MessageSquareIcon },
  { id: 'assurance', label: 'Scope assurance', icon: ClipboardCheck },
  { id: 'settings', label: 'Settings', icon: Settings2, section: 'Workspace' },
]

function MessageSquareIcon(props: React.ComponentProps<typeof Activity>) {
  return <FileQuestion {...props} />
}

function cn(...parts: Array<string | false | undefined | null>) {
  return parts.filter(Boolean).join(' ')
}

function formatDate(value?: string | null) {
  if (!value) return 'Not recorded'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

function StatusPill({ status, compact = false }: { status: string; compact?: boolean }) {
  const labelMap: Record<string, string> = {
    confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing',
    source_confirmed: 'Source confirmed', client_verified: 'Client verified',
    ai_proposed: 'AI proposed', unresolved: 'Unresolved',
    ready: 'Ready', needs_decision: 'Needs decision', blocked: 'Blocked',
    active: 'Active', resolved: 'Resolved', false_positive: 'False positive',
    open: 'Open', responded: 'Awaiting review', verified: 'Verified', deferred: 'Deferred',
    not_applicable: 'Not applicable', pending: 'Pending review', approved: 'Approved', dismissed: 'Dismissed',
    pending_review: 'Awaiting review', rejected: 'Returned', to_confirm: 'To be confirmed',
  }
  const key = status.toLowerCase().replaceAll(' ', '_')
  return <span className={cn('status-pill', `status-${key}` , compact && 'status-compact')}>{labelMap[key] || status.replaceAll('_', ' ')}</span>
}

function Button({ children, variant = 'primary', size = 'md', onClick, disabled, icon: Icon, className = '', type = 'button' }: {
  children: React.ReactNode; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md';
  onClick?: () => void; disabled?: boolean; icon?: typeof Plus; className?: string; type?: 'button' | 'submit'
}) {
  return <button type={type} disabled={disabled} className={cn('button', `button-${variant}`, `button-${size}`, className)} onClick={onClick}>{Icon && <Icon size={15} strokeWidth={2} />}{children}</button>
}

function IconButton({ icon: Icon, label, onClick, disabled }: { icon: typeof X; label: string; onClick?: () => void; disabled?: boolean }) {
  return <button type="button" className="icon-button" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon size={16} /></button>
}

function Card({ children, className = '', padding = 'md' }: { children: React.ReactNode; className?: string; padding?: 'sm' | 'md' | 'lg' }) {
  return <section className={cn('card', `card-${padding}`, className)}>{children}</section>
}

function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="section-heading-action">{action}</div>}</div>
}

function EmptyState({ icon: Icon, title, detail, action }: { icon: typeof FileText; title: string; detail: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><h3>{title}</h3><p>{detail}</p>{action}</div>
}

function Modal({ open, title, children, onClose, wide = false }: { open: boolean; title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  if (!open) return null
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className={cn('modal', wide && 'modal-wide')}><div className="modal-header"><h2>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></div>{children}</div></div>
}

function Toast({ message, kind, onClose }: { message: string; kind: 'success' | 'error' | 'info'; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 4200)
    return () => window.clearTimeout(timer)
  }, [message, onClose])
  return <div className={cn('toast', `toast-${kind}`)}><span>{kind === 'success' ? <CheckCircle2 size={17} /> : kind === 'error' ? <AlertCircle size={17} /> : <Info size={17} />}</span><p>{message}</p><button onClick={onClose} aria-label="Dismiss"><X size={15} /></button></div>
}

function GateCard({ title, gate, icon: Icon }: { title: string; gate: GateStatus; icon: typeof Target }) {
  const progress = gate.total_criteria > 0 ? Math.min(100, (gate.ready_count / gate.total_criteria) * 100) : gate.status === 'ready' ? 100 : 0
  return <div className="gate-card"><div className="gate-top"><div className="gate-icon"><Icon size={17} /></div><StatusPill status={gate.status} /></div><div className="gate-title">{title}</div><div className="gate-progress"><span style={{ width: `${progress}%` }} /></div><div className="gate-meta">{gate.ready_count} of {gate.total_criteria} criteria supported</div>{gate.reasons.length > 0 && <div className="gate-reasons">{gate.reasons.slice(0, 2).map((reason, index) => <div key={index}><span />{reason}</div>)}</div>}</div>
}

function Metric({ label, value, note, icon: Icon, tone = 'default' }: { label: string; value: string | number; note: string; icon: typeof Target; tone?: string }) {
  return <div className="metric-card"><div className={cn('metric-icon', `metric-${tone}`)}><Icon size={17} /></div><div className="metric-value">{value}</div><div className="metric-label">{label}</div><div className="metric-note">{note}</div></div>
}

function ActivityList({ items }: { items: ActivityItem[] }) {
  if (!items.length) return <p className="muted small-text">Activity will appear here as the project moves through review.</p>
  return <div className="activity-list">{items.slice(0, 7).map((item) => <div className="activity-row" key={item.id}><div className={cn('activity-icon', `activity-${item.type}`)}><Activity size={14} /></div><div className="activity-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><time>{formatDate(item.created_at)}</time></div>)}</div>
}

function WorkflowRail({ project }: { project: ProjectState }) {
  const steps = [
    { label: 'Analyse', ready: project.analysed },
    { label: 'Simulate', ready: project.scenarios.length > 0 },
    { label: 'Clarify', ready: project.questions.some((q) => q.status === 'verified') },
    { label: 'Validate', ready: project.analysed && project.requirements.length > 0 },
    { label: 'Finalise', ready: project.versions.length > 0 },
  ]
  return <div className="workflow-rail">{steps.map((step, index) => <div className={cn('workflow-step', step.ready && 'is-complete')} key={step.label}><span className="workflow-index">{step.ready ? <Check size={12} /> : String(index + 1).padStart(2, '0')}</span><span>{step.label}</span>{index < steps.length - 1 && <span className="workflow-connector" />}</div>)}</div>
}

function WorkspacePage({ project, readinessData, onAnalyse, onNavigate, busy }: {
  project: ProjectState; readinessData: ReadinessData | null; onAnalyse: (requestText: string) => void; onNavigate: (page: Page) => void; busy: boolean
}) {
  const [draft, setDraft] = useState(project.request_text)
  useEffect(() => setDraft(project.request_text), [project.id, project.request_text])
  const unanswered = project.questions.filter((q) => q.status !== 'verified' && q.status !== 'not_applicable')
  const pendingRevisions = project.revision_proposals.filter((proposal) => proposal.status === 'pending')
  const confirmedCount = project.requirements.filter((r) => r.status === 'confirmed' && ['source_confirmed', 'client_verified'].includes(r.evidence_state)).length
  return <div className="page-content">
    <SectionHeading eyebrow="PROJECT WORKSPACE" title="Scope before delivery" description="Turn the first client request into a shared, evidence backed understanding before anyone estimates or builds." action={<Button variant="secondary" icon={RefreshCw} onClick={() => onAnalyse(draft)} disabled={busy || !draft.trim()}>Run analysis</Button>} />
    <div className="workspace-overview">
      <div className="workspace-main">
        <Card className="request-card" padding="lg">
          <div className="card-heading"><div><div className="eyebrow">CLIENT REQUEST</div><h2>Original brief</h2><p>The source remains unchanged. Every finding points back to this text.</p></div><span className="source-tag"><LockKeyhole size={12} /> Source record</span></div>
          <textarea className="request-input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Paste the request exactly as the client sent it." />
          <div className="request-footer"><span>{draft.trim().length.toLocaleString()} characters</span><div><Button variant="ghost" onClick={() => setDraft(project.request_text)}>Reset text</Button><Button icon={WandSparkles} onClick={() => onAnalyse(draft)} disabled={busy || draft.trim().length < 20}>{busy ? 'Analysing' : project.analysed ? 'Reanalyse request' : 'Analyse request'}</Button></div></div>
          {project.analysis_note && <div className="analysis-note"><Info size={15} />{project.analysis_note}</div>}
        </Card>
        <div className="metric-grid four">
          <Metric label="Requirements" value={project.requirements.length} note={`${confirmedCount} evidence supported`} icon={ListChecks} tone="teal" />
          <Metric label="Open decisions" value={unanswered.length} note={`${project.questions.filter((q) => q.blocker && q.status !== 'verified').length} critical blockers`} icon={FileQuestion} tone="amber" />
          <Metric label="Failure scenarios" value={project.scenarios.length} note={`${project.scenarios.filter((s) => s.status === 'active').length} active risks`} icon={ShieldAlert} tone="violet" />
          <Metric label="Verified answers" value={project.questions.filter((q) => q.status === 'verified').length} note="Human reviewed decisions" icon={BadgeCheck} tone="green" />
        </div>
        <div className="two-column">
          <Card>
            <div className="card-heading"><div><div className="eyebrow">PROJECT FLOW</div><h2>Five stages, one source of truth</h2></div><span className="micro-label">{project.analysed ? 'In progress' : 'Not started'}</span></div>
            <div className="stage-list">{[
              { name: 'Analyse', detail: 'Extract requirements and map evidence.', page: 'requirements' as Page, icon: FileCheck2, count: `${project.requirements.length} findings` },
              { name: 'Simulate', detail: 'Compare plausible interpretations and failure paths.', page: 'premortem' as Page, icon: GitCompareArrows, count: `${project.scenarios.length} scenarios` },
              { name: 'Clarify', detail: 'Ask only applicable questions, then verify the response.', page: 'clarification' as Page, icon: FileQuestion, count: `${unanswered.length} open` },
              { name: 'Validate', detail: 'Check evidence, dependencies and both readiness gates.', page: 'assurance' as Page, icon: ShieldCheck, count: 'Scope checks' },
              { name: 'Finalise', detail: 'Edit, version and export the reviewed brief.', page: 'assurance' as Page, icon: FileText, count: `${project.versions.length} versions` },
            ].map((stage, index) => <button className="stage-row" key={stage.name} onClick={() => onNavigate(stage.page)}><span className="stage-number">0{index + 1}</span><span className="stage-icon"><stage.icon size={17} /></span><span className="stage-copy"><strong>{stage.name}</strong><span>{stage.detail}</span></span><span className="stage-count">{stage.count}</span><ChevronRight size={16} /></button>)}</div>
          </Card>
          <Card>
            <div className="card-heading"><div><div className="eyebrow">READINESS</div><h2>Commitment gates</h2></div><span className="micro-label">Live assessment</span></div>
            {readinessData ? <div className="gate-stack"><GateCard title="Estimate readiness" gate={readinessData.gates.estimate} icon={Target} /><GateCard title="Development readiness" gate={readinessData.gates.development} icon={Boxes} /></div> : <div className="inline-loading">Loading readiness…</div>}
            <div className="gate-footnote"><ShieldCheck size={14} /> A clear estimate does not automatically mean development can start.</div>
          </Card>
        </div>
      </div>
      <aside className="workspace-side">
        <Card className="next-step-card" padding="lg">
          <div className="eyebrow">NEXT BEST ACTION</div>
          <div className="next-step-icon"><Target size={19} /></div>
          <h2>{!project.analysed ? 'Analyse the client request' : pendingRevisions.length ? 'Review the proposed scope changes' : unanswered.length ? 'Resolve the highest impact decision' : 'Review the scope gates'}</h2>
          <p>{!project.analysed ? 'Start with evidence extraction. The system will not invent missing requirements.' : pendingRevisions.length ? 'The client response has been verified. Approve or dismiss the linked brief revision before it changes confirmed scope.' : unanswered.length ? 'Blockers appear before scored questions. Each verified response updates the dependent scope.' : 'Your open questions are resolved. Check both gates before preparing a commitment.'}</p>
          <Button block icon={ArrowRight} onClick={() => onNavigate(!project.analysed ? 'requirements' : pendingRevisions.length ? 'assurance' : unanswered.length ? 'clarification' : 'assurance')}>{!project.analysed ? 'Review requirements' : pendingRevisions.length ? 'Review brief revision' : unanswered.length ? 'Open clarification' : 'Review readiness'}</Button>
        </Card>
        <Card>
          <div className="card-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Project history</h2></div><button className="text-button" onClick={() => onNavigate('clarification')}>View all</button></div>
          <ActivityList items={project.activities} />
        </Card>
        <div className="trust-note"><ShieldCheck size={16} /><div><strong>Evidence stays separate from hypotheses</strong><p>Only source supported or client verified decisions can enter confirmed scope. Simulations never change project facts.</p></div></div>
      </aside>
    </div>
  </div>
}

function HighlightedRequest({ project, selectedId, onSelect }: { project: ProjectState; selectedId: string | null; onSelect: (id: string) => void }) {
  const segments = useMemo(() => {
    const spans = project.requirements.filter((r) => r.evidence_source === 'request' && r.evidence_start !== null && r.evidence_end !== null && r.evidence_end > r.evidence_start)
      .map((r) => ({ start: r.evidence_start as number, end: r.evidence_end as number, id: r.id }))
      .sort((a, b) => a.start - b.start || b.end - a.end)
    const output: { text: string; id?: string }[] = []
    let cursor = 0
    for (const span of spans) {
      if (span.start < cursor || span.start > project.request_text.length) continue
      if (span.start > cursor) output.push({ text: project.request_text.slice(cursor, span.start) })
      output.push({ text: project.request_text.slice(span.start, span.end), id: span.id })
      cursor = span.end
    }
    if (cursor < project.request_text.length) output.push({ text: project.request_text.slice(cursor) })
    return output
  }, [project.request_text, project.requirements])
  return <div className="source-document">{segments.map((segment, index) => segment.id ? <button key={`${segment.id}-${index}`} className={cn('source-highlight', selectedId === segment.id && 'selected')} onClick={() => onSelect(segment.id!)}>{segment.text}</button> : <span key={index}>{segment.text}</span>)}</div>
}

function RequirementCard({ requirement, selected, onClick }: { requirement: Requirement; selected: boolean; onClick: () => void }) {
  return <button className={cn('requirement-row', selected && 'selected')} onClick={onClick}><span className={cn('requirement-marker', `marker-${requirement.status}`)}>{requirement.status === 'confirmed' ? <Check size={13} /> : requirement.status === 'unclear' ? <CircleHelp size={13} /> : <AlertCircle size={13} />}</span><span className="requirement-main"><strong>{requirement.title}</strong><span>{requirement.description}</span><small>{requirement.category} <span>·</span> {requirement.impact_area}</small></span>{requirement.tags.includes('conflict') && <span className="conflict-label">Conflict</span>}<StatusPill status={requirement.status} compact /><ChevronRight size={15} /></button>
}

function RequirementsPage({ project, onUpdate, busy }: { project: ProjectState; onUpdate: (id: string, data: Record<string, unknown>) => Promise<void>; busy: boolean }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(project.requirements[0]?.id || null)
  const [editDescription, setEditDescription] = useState('')
  const [editTitle, setEditTitle] = useState('')
  useEffect(() => { if (!project.requirements.some((r) => r.id === selectedId)) setSelectedId(project.requirements[0]?.id || null) }, [project.requirements, selectedId])
  const selected = project.requirements.find((r) => r.id === selectedId) || null
  useEffect(() => { setEditTitle(selected?.title || ''); setEditDescription(selected?.description || '') }, [selected?.id])
  const visible = project.requirements.filter((r) => (filter === 'all' || (filter === 'conflicts' ? r.tags.includes('conflict') : r.status === filter)) && `${r.title} ${r.description} ${r.category}`.toLowerCase().includes(search.toLowerCase()))
  if (!project.analysed) return <div className="page-content"><SectionHeading title="Requirement intelligence" description="Inspect each requirement against the exact client wording." /><EmptyState icon={FileCheck2} title="No analysis yet" detail="Analyse the source request in the project workspace to create evidence linked findings." /></div>
  return <div className="page-content">
    <SectionHeading eyebrow="ANALYSE" title="Requirement intelligence" description="Separate what the client stated from what still needs a decision. Every source finding links to its original wording." />
    <div className="requirement-layout">
      <Card className="source-card" padding="lg">
        <div className="card-heading"><div><div className="eyebrow">ORIGINAL CLIENT REQUEST</div><h2>Source evidence</h2><p>Choose a highlighted phrase to inspect its linked requirement.</p></div><span className="source-tag"><LockKeyhole size={12} /> Read only</span></div>
        <HighlightedRequest project={project} selectedId={selectedId} onSelect={setSelectedId} />
        <div className="source-legend"><span><i className="legend-confirmed" /> Evidence found</span><span><i className="legend-unclear" /> Ambiguous intent</span><span><i className="legend-missing" /> Not stated</span></div>
      </Card>
      <div className="requirement-register">
        <Card padding="md">
          <div className="register-header"><div><div className="eyebrow">EVIDENCE REGISTER</div><h2>{project.requirements.length} requirements found</h2></div><span className="micro-label">{project.analysis_engine === 'langgraph_groq' ? 'LangGraph · GPT OSS 120B' : project.analysis_engine === 'gemini' ? 'Gemini analysis' : 'Rule based analysis'}</span></div>
          <div className="filter-row"><div className="search-field"><Search size={15} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search requirements" /></div><div className="segmented-filters">{['all', 'confirmed', 'unclear', 'missing', 'conflicts'].map((item) => <button key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item === 'all' ? 'All' : item[0].toUpperCase() + item.slice(1)} <span>{item === 'all' ? project.requirements.length : item === 'conflicts' ? project.requirements.filter((r) => r.tags.includes('conflict')).length : project.requirements.filter((r) => r.status === item).length}</span></button>)}</div></div>
          <div className="requirement-list">{visible.map((requirement) => <RequirementCard key={requirement.id} requirement={requirement} selected={selectedId === requirement.id} onClick={() => setSelectedId(requirement.id)} />)}{visible.length === 0 && <div className="empty-inline">No requirements match this filter.</div>}</div>
        </Card>
        {selected && <Card className="evidence-detail" padding="lg">
          <div className="detail-heading"><div><div className="eyebrow">REQUIREMENT DETAIL</div><h2>{selected.title}</h2></div><StatusPill status={selected.evidence_state} /></div>
          <div className="detail-grid"><div><span className="field-label">Classification</span><StatusPill status={selected.status} />{selected.tags.includes('conflict') && <span className="conflict-label detail-conflict">Conflicting source statements</span>}</div><div><span className="field-label">Evidence source</span><span className="field-value">{selected.evidence_source === 'request' ? 'Original request' : selected.evidence_source === 'client_response' ? 'Client response' : 'Not available'}</span></div><div><span className="field-label">Confidence</span><span className="field-value">{Math.round(selected.confidence * 100)}%</span></div><div><span className="field-label">Decision impact</span><span className="field-value">{selected.impact_area}</span></div></div>
          <div className="evidence-quote"><div className="quote-label"><FileText size={13} /> EVIDENCE</div>{selected.evidence_quote ? <blockquote>“{selected.evidence_quote}”</blockquote> : <p className="muted">No exact source phrase was found. This item remains unresolved until a client response is reviewed.</p>}</div>
          <label className="field-label" htmlFor="req-title">Requirement title</label><input id="req-title" className="text-input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
          <label className="field-label" htmlFor="req-description">Analyst note</label><textarea id="req-description" className="text-area small-area" value={editDescription} onChange={(e) => setEditDescription(e.target.value)} />
          <div className="detail-footer"><span className="muted small-text">Editing title or note removes source confirmation until re reviewed.</span><Button size="sm" onClick={() => onUpdate(selected.id, { title: editTitle, description: editDescription })} disabled={busy || (editTitle === selected.title && editDescription === selected.description)}>Save review</Button></div>
        </Card>}
      </div>
    </div>
    <div className="bottom-trust"><ShieldCheck size={15} /> The system does not treat inferred implementation details as facts. Unclear and missing items stay outside confirmed scope.</div>
  </div>
}

function ScenarioCard({ scenario, index, onSelect, active }: { scenario: Scenario; index: number; onSelect: () => void; active: boolean }) {
  return <button className={cn('scenario-card', active && 'selected')} onClick={onSelect}><div className="scenario-top"><span className="scenario-index">0{index + 1}</span><StatusPill status={scenario.status} compact /><span className={cn('severity-tag', `severity-${scenario.severity}`)}>Severity {scenario.severity}/5</span></div><h3>{scenario.title}</h3><p>{scenario.consequence}</p><div className="scenario-footer"><span>{scenario.question_ids.length ? 'Linked clarification' : 'Evidence review'}</span><ChevronRight size={15} /></div></button>
}

function PremortemPage({ project, onPreview, onReviewScenario }: { project: ProjectState; onPreview: (questionId: string, answer: string) => Promise<any>; onReviewScenario: (scenarioId: string, status: 'active' | 'false_positive') => Promise<void> }) {
  const [selectedScenarioId, setSelectedScenarioId] = useState(project.scenarios[0]?.id || null)
  const [selectedQuestionId, setSelectedQuestionId] = useState(project.questions[0]?.id || '')
  const [answer, setAnswer] = useState('')
  const [preview, setPreview] = useState<any>(null)
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [selectedPath, setSelectedPath] = useState<'a' | 'b'>('a')
  const activeScenario = project.scenarios.find((s) => s.id === selectedScenarioId) || project.scenarios[0]
  const linkedQuestion = project.questions.find((q) => activeScenario?.question_ids.includes(q.id))
  useEffect(() => { if (!project.scenarios.some((s) => s.id === selectedScenarioId)) setSelectedScenarioId(project.scenarios[0]?.id || null) }, [project.scenarios, selectedScenarioId])
  const runPreview = async () => {
    if (!selectedQuestionId || !answer.trim()) return
    setLoadingPreview(true)
    try { setPreview(await onPreview(selectedQuestionId, answer.trim())) } finally { setLoadingPreview(false) }
  }
  if (!project.analysed) return <div className="page-content"><SectionHeading title="AI project pre mortem lab" description="Stress test alternative interpretations before building." /><EmptyState icon={ShieldAlert} title="Analysis required" detail="Run requirement analysis to seed source linked failure scenarios." /></div>
  return <div className="page-content">
    <SectionHeading eyebrow="SIMULATE" title="AI project pre mortem lab" description="One ambiguous request can produce two different products. Explore the failure path before it becomes rework." action={<span className="flagship-label"><Sparkles size={13} /> Flagship capability</span>} />
    <div className="premortem-banner"><div className="banner-copy"><span className="banner-kicker">COUNTERFACTUAL TESTING</span><h2>Test the interpretation, not the client.</h2><p>Compare plausible scope paths. Every scenario stays hypothetical until a client response is reviewed and verified.</p></div><div className="banner-stat"><strong>{project.scenarios.length.toString().padStart(2, '0')}</strong><span>Scenarios generated</span><div className="banner-stat-line" /></div><div className="banner-stat"><strong>{project.scenarios.filter((s) => s.status === 'active').length.toString().padStart(2, '0')}</strong><span>Unresolved paths</span><div className="banner-stat-line" /></div></div>
    <div className="simulation-results-grid">
      <div><span>Active hypotheses</span><strong>{project.scenarios.filter((s) => s.status === 'active').length}</strong><small>Still need a decision</small></div>
      <div><span>Resolved after review</span><strong>{project.scenarios.filter((s) => s.status === 'resolved').length}</strong><small>Verified answers applied</small></div>
      <div><span>False positives</span><strong>{project.scenarios.filter((s) => s.status === 'false_positive').length}</strong><small>Excluded after human review</small></div>
      <div><span>Evidence coverage</span><strong>{project.scenarios.filter((s) => s.evidence_quote).length}/{project.scenarios.length}</strong><small>Scenarios linked to source phrases</small></div>
    </div>
    <div className="scenario-section-heading"><div><h2>Failure scenario library</h2><p>Source linked hypotheses generated from open requirements.</p></div><span className="micro-label">{project.scenarios.filter((s) => s.status === 'resolved').length} resolved</span></div>
    {project.scenarios.length ? <div className="scenario-grid">{project.scenarios.map((scenario, index) => <ScenarioCard key={scenario.id} scenario={scenario} index={index} active={activeScenario?.id === scenario.id} onSelect={() => { setSelectedScenarioId(scenario.id); setSelectedPath('a'); setPreview(null) }} />)}</div> : <EmptyState icon={ShieldAlert} title="No failure scenarios" detail="No counterfactual paths were generated for this request." />}
    {activeScenario && <><Card className="visual-simulation-card" padding="lg"><div className="visual-simulation-heading"><div><div className="eyebrow">WHAT IF · INTERACTIVE MODEL</div><h2>Explore the scope split in 3D</h2><p>Switch between plausible outcomes. The paths are hypothetical and do not modify confirmed scope.</p></div><div className="visual-path-switch"><button className={selectedPath === 'a' ? 'active' : ''} onClick={() => { setSelectedPath('a'); setPreview(null) }}>Path A · Catalogue</button><button className={selectedPath === 'b' ? 'active' : ''} onClick={() => { setSelectedPath('b'); setPreview(null) }}>Path B · Transactional</button></div></div><ScopeSimulationVisual scenario={activeScenario} selectedPath={selectedPath} previewActive={Boolean(preview)} /><div className="visual-path-detail"><span>{selectedPath === 'a' ? 'SELECTED INTERPRETATION A' : 'SELECTED INTERPRETATION B'}</span><strong>{selectedPath === 'a' ? activeScenario.alternative_a : activeScenario.alternative_b}</strong><p>{preview ? 'A what if preview is active below. This is a hypothetical impact only.' : 'Select a path to inspect how deliverables and dependencies can diverge.'}</p></div></Card><div className="scenario-detail-grid">
      <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">HYPOTHETICAL FAILURE PATH</div><h2>{activeScenario.title}</h2></div><span className="severity-tag severity-5">Risk {activeScenario.severity}/5</span></div><div className="failure-chain"><div className="chain-node"><span>01</span><strong>Ambiguous source</strong><p>{activeScenario.evidence_quote ? `“${activeScenario.evidence_quote}”` : 'A missing or unclear decision'}</p></div><div className="chain-arrow"><ArrowDownRight size={16} /></div><div className="chain-node"><span>02</span><strong>Different interpretation</strong><p>{activeScenario.failure_chain}</p></div><div className="chain-arrow"><ArrowDownRight size={16} /></div><div className="chain-node consequence"><span>03</span><strong>Potential consequence</strong><p>{activeScenario.consequence}</p></div></div><div className="residual-risk"><AlertTriangle size={15} /><div><strong>Residual risk</strong><p>{activeScenario.residual_risk || 'Review any remaining implementation decisions after the primary clarification.'}</p></div></div></Card>
      <Card padding="lg"><div className="eyebrow">COUNTERFACTUAL SCOPE COMPARISON</div><h2 className="comparison-title">Two plausible outcomes</h2><div className="comparison-columns"><div className="interpretation interpretation-a"><span>INTERPRETATION A</span><h3>{activeScenario.alternative_a.split('.')[0] || 'Option A'}</h3><p>{activeScenario.alternative_a}</p></div><div className="interpretation interpretation-b"><span>INTERPRETATION B</span><h3>{activeScenario.alternative_b.split('.')[0] || 'Option B'}</h3><p>{activeScenario.alternative_b}</p></div></div><div className="scenario-question"><span className="question-dot" /><div><strong>Clarification needed</strong><p>{linkedQuestion?.text || 'Review the related decision in the clarification centre.'}</p></div><button className="text-button" onClick={() => window.dispatchEvent(new CustomEvent('briefready:navigate', { detail: 'clarification' }))}>Open question <ArrowRight size={13} /></button></div><div className="scenario-review-actions">{activeScenario.status === 'false_positive' ? <><span className="muted small-text">Excluded from question ranking after human review.</span><Button variant="secondary" size="sm" onClick={() => onReviewScenario(activeScenario.id, 'active')}>Return to active review</Button></> : <><span className="muted small-text">A reviewer can mark an irrelevant hypothesis without deleting its source trace.</span><Button variant="secondary" size="sm" onClick={() => onReviewScenario(activeScenario.id, 'false_positive')}>Mark as false positive</Button></>}</div></Card>
    </div>
    <Card className="impact-map-card" padding="lg"><div className="card-heading"><div><div className="eyebrow">IMPACT MAP</div><h2>What this scenario can affect</h2><p>Connected requirements, deliverables and dependent decisions. The map is a read only projection of the current graph.</p></div><span className="micro-label">{activeScenario.requirement_ids.length} linked requirements</span></div><div className="impact-map-grid">{activeScenario.requirement_ids.map((requirementId) => { const requirement = project.requirements.find((r) => r.id === requirementId); if (!requirement) return null; const relatedQuestions = project.questions.filter((q) => q.requirement_id === requirementId); return <div className="impact-map-item" key={requirementId}><div className="impact-map-top"><span className="impact-map-node"><Layers3 size={14} /></span><StatusPill status={requirement.evidence_state} compact /></div><strong>{requirement.title}</strong><p>{requirement.deliverable || requirement.impact_area}</p><div className="impact-map-dependencies">{relatedQuestions.map((q) => <span key={q.id}><GitBranch size={11} />{q.category}: {q.status.replaceAll('_', ' ')}</span>)}</div></div> })}{activeScenario.requirement_ids.length === 0 && <p className="muted small-text">No requirement links were created for this scenario.</p>}</div>{activeScenario.status === 'resolved' && <div className="resolved-note"><CheckCircle2 size={14} /><span>Verified answer: {linkedQuestion?.selected_answer || 'Decision reviewed'}. Residual risk is retained for delivery planning.</span></div>}</Card></>}
    <Card className="whatif-card" padding="lg"><div className="card-heading"><div><div className="eyebrow">WHAT IF SANDBOX</div><h2>Preview an answer before it becomes a decision</h2><p>Test the downstream effect without altering confirmed scope or the canonical decision graph.</p></div><span className="sandbox-tag">Isolated simulation</span></div><div className="whatif-controls"><div className="form-field"><label>Decision to explore</label><select className="text-input" value={selectedQuestionId} onChange={(e) => { setSelectedQuestionId(e.target.value); setPreview(null) }}>{project.questions.map((q) => <option key={q.id} value={q.id}>{q.category}: {q.text}</option>)}</select></div><div className="form-field"><label>Hypothetical client answer</label><input className="text-input" value={answer} onChange={(e) => { setAnswer(e.target.value); setPreview(null) }} placeholder="Example: browse only, no online purchases" /></div><Button icon={Zap} onClick={runPreview} disabled={!selectedQuestionId || !answer.trim() || loadingPreview}>{loadingPreview ? 'Simulating' : 'Run what if'}</Button></div>
      {preview && <div className="preview-result"><div className="preview-result-header"><CheckCircle2 size={16} /><strong>Hypothetical impact preview</strong><span>Canonical project state unchanged</span></div><div className="preview-impact-list">{preview.impact.map((item: string, index: number) => <div key={index}><span>{String(index + 1).padStart(2, '0')}</span>{item}</div>)}</div><p className="muted small-text">{preview.notice}</p></div>}
    </Card>
    <div className="bottom-trust"><ShieldCheck size={15} /> Hypotheses are not facts. A verified answer triggers scenario re evaluation, but never silently changes confirmed scope.</div>
  </div>
}

function QuestionResponseEditor({ question, responses, onRecord, onVerify, onReject, onNotApplicable, onRestore, busy }: {
  question: QueueQuestion; responses: ResponseRecord[]; onRecord: (text: string, answer: string) => Promise<void>;
  onVerify: (responseId: string, answer: string, approved: boolean) => Promise<void>; onReject: (responseId: string) => Promise<void>;
  onNotApplicable: (questionId: string) => Promise<void>; onRestore: (questionId: string) => Promise<void>; busy: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const [responseText, setResponseText] = useState(question.response_text || '')
  const [answer, setAnswer] = useState(question.selected_answer || '')
  const [reviewNote, setReviewNote] = useState('')
  const response = responses.filter((r) => r.question_id === question.id).sort((a, b) => b.created_at.localeCompare(a.created_at))[0]
  const quickOptions: Record<string, string[]> = {
    Commerce: ['Browse only, no online purchasing', 'Customers can purchase products online'],
    Payments: ['Product purchases', 'Consultation bookings', 'Both products and consultations'],
    Booking: ['Manual confirmation', 'Instant booking from available slots'],
  }
  return <div className={cn('question-card', expanded && 'expanded')}>
    <div className="question-card-main"><div className="question-rank">{question.rank ? String(question.rank).padStart(2, '0') : <Clock3 size={15} />}</div><div className="question-content"><div className="question-tags"><span className={cn('priority-tag', question.blocker ? 'priority-blocker' : !question.prerequisites_met ? 'priority-dependency' : question.rank === null && question.status !== 'verified' ? 'priority-deferred' : 'priority-scored')}>{question.blocker ? 'Mandatory blocker' : !question.prerequisites_met ? 'Waiting on prerequisite' : question.rank === null && question.status !== 'verified' ? 'Deferred by ranking' : `Priority ${question.priority.toFixed(2)}`}</span><span>{question.category}</span>{question.status === 'responded' && <StatusPill status="responded" compact />}</div><h3>{question.text}</h3><p>{question.context}</p><div className="question-meta"><span><AlertCircle size={12} /> Severity {question.severity}/5</span><span><Clock3 size={12} /> Answer effort {question.effort}/5</span><span><GitBranch size={12} /> {question.coverage_count} linked risks</span></div></div><div className="question-actions">{question.status === 'verified' ? <StatusPill status="verified" /> : question.status === 'not_applicable' ? <><StatusPill status="not_applicable" /><Button variant="ghost" size="sm" onClick={() => onRestore(question.id)} disabled={busy}>Restore</Button></> : <><Button variant="secondary" size="sm" onClick={() => setExpanded((value) => !value)}>{question.status === 'responded' ? 'Review response' : expanded ? 'Close' : 'Record response'}</Button>{question.status === 'open' && <Button variant="ghost" size="sm" onClick={() => onNotApplicable(question.id)} disabled={busy}>Not applicable</Button>}</>}<button className="plain-expand" onClick={() => setExpanded((value) => !value)} aria-label="Expand question"><ChevronDown size={16} /></button></div></div>
    {!question.prerequisites_met && <div className="dependency-notice"><LockKeyhole size={13} /> This decision is waiting for a prerequisite answer.</div>}
    {expanded && <div className="question-expanded">
      {question.status === 'responded' && response?.status === 'pending_review' ? <div className="review-panel"><div className="review-heading"><div><div className="eyebrow">CLIENT RESPONSE</div><h4>Review before changing scope</h4></div><StatusPill status="pending_review" /></div><div className="client-response-quote">“{response.text}”</div><label className="field-label">Verified interpretation</label><input className="text-input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write the exact decision to approve" /><label className="field-label">Reviewer note</label><input className="text-input" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Optional review note" /><div className="expanded-actions"><Button variant="secondary" onClick={() => onReject(response.id)} disabled={busy}>Return for clarification</Button><Button icon={CheckCheck} onClick={() => onVerify(response.id, answer, true)} disabled={busy || !answer.trim()}>Verify decision</Button></div><p className="helper-text">Verification records the response as client evidence and reruns linked scope checks. The brief revision remains subject to review.</p></div> : question.status === 'verified' ? <div className="verified-summary"><BadgeCheck size={17} /><div><strong>Decision verified</strong><p>{question.selected_answer}</p><Button variant="ghost" size="sm" onClick={() => window.dispatchEvent(new CustomEvent('briefready:reopen', { detail: question.id }))}>Reopen decision</Button></div></div> : question.status === 'not_applicable' ? <div className="verified-summary"><BadgeCheck size={17} /><div><strong>Marked not applicable</strong><p>{question.resolution_note}</p></div></div> : <div className="response-form"><label className="field-label">Client response</label><textarea className="text-area" value={responseText} onChange={(e) => setResponseText(e.target.value)} placeholder="Paste the client's reply or record the decision from a call." /><label className="field-label">Decision to verify</label>{quickOptions[question.category] && <div className="quick-answer-row">{quickOptions[question.category].map((option) => <button className={cn('quick-answer', answer === option && 'selected')} key={option} onClick={() => setAnswer(option)}>{option}</button>)}</div>}<input className="text-input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Enter the interpretation that the client confirmed" /><div className="expanded-actions"><span className="helper-text">Saved response requires human review.</span><Button icon={Send} onClick={() => onRecord(responseText, answer)} disabled={busy || !responseText.trim() || !answer.trim()}>Save for review</Button></div></div>}
      <div className="priority-explanation"><Lightbulb size={14} /><span>{question.explanation}</span></div>
    </div>}
  </div>
}

function DecisionGraph({ project }: { project: ProjectState }) {
  const nodes: Node[] = []
  const edges: Edge[] = []
  const visibleRequirements = project.requirements.slice(0, 10)
  const visibleQuestions = project.questions.slice(0, 12)
  const visibleScenarios = project.scenarios.slice(0, 8)
  visibleRequirements.forEach((req, index) => nodes.push({ id: `req-${req.id}`, position: { x: 0, y: index * 116 }, data: { label: <div className="graph-node-content"><small>REQUIREMENT</small><strong>{req.title}</strong><StatusPill status={req.status} compact /></div> }, style: { width: 205, borderRadius: 9, padding: 12, border: '1px solid #dfe5eb', background: '#fff', boxShadow: '0 2px 6px rgba(17,34,54,.03)' } }))
  visibleQuestions.forEach((q, index) => {
    nodes.push({ id: `q-${q.id}`, position: { x: 330, y: index * 116 }, data: { label: <div className="graph-node-content"><small>DECISION</small><strong>{q.text}</strong><StatusPill status={q.status} compact /></div> }, style: { width: 230, borderRadius: 9, padding: 12, border: `1px solid ${q.blocker ? '#e9c9a5' : '#dfe5eb'}`, background: q.status === 'verified' ? '#f1f8f5' : '#fff', boxShadow: '0 2px 6px rgba(17,34,54,.03)' } })
    if (q.requirement_id) edges.push({ id: `rq-${q.id}`, source: `req-${q.requirement_id}`, target: `q-${q.id}`, animated: false, style: { stroke: '#9aabb7', strokeWidth: 1.25 } })
    q.prerequisite_question_ids.forEach((dependency) => edges.push({ id: `dep-${dependency}-${q.id}`, source: `q-${dependency}`, target: `q-${q.id}`, label: 'requires', labelStyle: { fontSize: 10, fill: '#73818f' }, style: { stroke: '#0f8f83', strokeWidth: 1.5, strokeDasharray: '4 4' } }))
  })
  visibleScenarios.forEach((s, index) => {
    nodes.push({ id: `s-${s.id}`, position: { x: 705, y: index * 136 }, data: { label: <div className="graph-node-content"><small>FAILURE SCENARIO · {s.severity}/5</small><strong>{s.title}</strong><StatusPill status={s.status} compact /></div> }, style: { width: 218, borderRadius: 9, padding: 12, border: '1px solid #e8dfe9', background: '#fff', boxShadow: '0 2px 6px rgba(17,34,54,.03)' } })
    s.question_ids.forEach((questionId) => edges.push({ id: `qs-${questionId}-${s.id}`, source: `q-${questionId}`, target: `s-${s.id}`, style: { stroke: '#a8a5bd', strokeWidth: 1.2 } }))
  })
  return <div className="decision-graph"><div className="graph-legend"><span><i className="graph-dot requirement-dot" /> Requirements</span><span><i className="graph-dot question-dot-legend" /> Decisions</span><span><i className="graph-dot scenario-dot" /> Failure scenarios</span><span><i className="graph-line" /> Prerequisite</span></div><ReactFlow nodes={nodes} edges={edges} fitView fitViewOptions={{ padding: 0.2 }} minZoom={0.25} maxZoom={1.3} proOptions={{ hideAttribution: true }} nodesDraggable={false} nodesConnectable={false} elementsSelectable><Background color="#e5eaee" gap={20} /><Controls showInteractive={false} /><MiniMap pannable zoomable nodeColor={(node) => node.id.startsWith('req-') ? '#0c8f83' : node.id.startsWith('q-') ? '#d49a4c' : '#7e6c91'} /></ReactFlow></div>
}

function AgentStudioPage({ project, health, onRun, busy }: {
  project: ProjectState
  health: { groq_enabled: boolean; tavily_enabled: boolean; agent_model: string } | null
  onRun: (task: string, useResearch: boolean) => Promise<void>
  busy: boolean
}) {
  const [task, setTask] = useState('Audit this project for hidden scope assumptions, simulate the highest impact failure paths, and prepare the next client decisions.')
  const [useResearch, setUseResearch] = useState(true)
  const [selectedLens, setSelectedLens] = useState('Full scope audit')
  const [selectedSimulationIndex, setSelectedSimulationIndex] = useState(0)
  const [selectedSimulationPath, setSelectedSimulationPath] = useState<'a' | 'b'>('a')
  const run = project.agent_runs?.[0]
  const activeAgentPath = run?.simulation_paths?.[Math.min(selectedSimulationIndex, Math.max(0, run.simulation_paths.length - 1))]
  const agentVisualScenario: Scenario | null = activeAgentPath ? {
    id: `agent-${run?.id}-${selectedSimulationIndex}`,
    title: activeAgentPath.label,
    failure_chain: activeAgentPath.description,
    consequence: (activeAgentPath.scope_changes || []).join(' · '),
    severity: Math.max(1, Math.min(5, activeAgentPath.risk_score)),
    requirement_ids: [], question_ids: [],
    alternative_a: activeAgentPath.scope_changes?.[0] || activeAgentPath.description || 'Interpretation A remains hypothetical.',
    alternative_b: activeAgentPath.scope_changes?.[1] || 'Alternative implementation path requires client clarification.',
    evidence_quote: '', status: 'active', residual_risk: 'Recheck after a human verified client answer.', created_at: run?.created_at || new Date().toISOString(),
  } : null
  const presets = [
    { label: 'Full scope audit', value: 'Audit this project for hidden scope assumptions, simulate the highest impact failure paths, and prepare the next client decisions.' },
    { label: 'Pre mortem', value: 'Stress test the project using counterfactual interpretations. Identify failure chains, affected deliverables, and residual risks.' },
    { label: 'Clarification plan', value: 'Create a dependency aware client clarification plan. Put mandatory blockers first and explain severity and response effort.' },
    { label: 'Delivery readiness', value: 'Review the evidence, dependencies, estimate readiness, development readiness, and scope consistency before commitment.' },
  ]
  return <div className="page-content agent-page">
    <SectionHeading eyebrow="LANGGRAPH AGENT WORKFLOW" title="Scope agent studio" description="A research aware agent workflow that plans, retrieves, reasons, validates evidence, and prepares changes for human review." action={<span className="agent-model-pill"><span className={health?.groq_enabled ? 'agent-status-dot online' : 'agent-status-dot'} />{health?.groq_enabled ? health.agent_model : 'Groq not configured'}</span>} />
    <div className="agent-studio-hero">
      <div className="agent-hero-copy"><span className="agent-hero-overline">BRIEFREADY INTELLIGENCE ENGINE</span><h2>Make the next decision obvious.</h2><p>Orchestrate scope analysis with GPT OSS 120B, optional Tavily research, deterministic evidence checks, and a reviewable result. The agent never writes assumptions into confirmed scope.</p><div className="agent-capabilities"><span><CheckCircle2 size={14} /> Evidence aware</span><span><GitBranch size={14} /> Dependency guided</span><span><ShieldCheck size={14} /> Human approved</span></div></div>
      <div className="agent-hero-visual"><div className="agent-orbit orbit-one" /><div className="agent-orbit orbit-two" /><div className="agent-core"><Bot size={35} /><span>AGENT</span></div><div className="agent-orbit-node node-one"><Search size={15} /></div><div className="agent-orbit-node node-two"><Network size={15} /></div><div className="agent-orbit-node node-three"><ShieldCheck size={15} /></div></div>
    </div>
    <div className="agent-workspace-grid">
      <Card className="agent-run-card" padding="lg">
        <div className="card-heading"><div><div className="eyebrow">NEW AGENT RUN</div><h2>Choose a workflow</h2><p>Runs against the active project request and current scope state.</p></div><span className="micro-label">GUEST SESSION</span></div>
        <div className="agent-preset-row">{presets.map((preset) => <button key={preset.label} className={selectedLens === preset.label ? 'selected' : ''} onClick={() => { setSelectedLens(preset.label); setTask(preset.value) }}>{preset.label}</button>)}</div>
        <label className="field-label">Agent instruction</label><textarea className="text-area agent-task-input" value={task} onChange={(event) => { setTask(event.target.value); setSelectedLens('Custom instruction') }} maxLength={3000} />
        <label className="agent-research-toggle"><input type="checkbox" checked={useResearch} onChange={(event) => setUseResearch(event.target.checked)} /><span className="agent-toggle-copy"><strong>Allow Tavily web research</strong><small>{health?.tavily_enabled ? 'Search public technical and domain references for context. Search results never count as client evidence.' : 'Tavily key not configured. The workflow will run without external research.'}</small></span><span className={health?.tavily_enabled ? 'provider-dot online' : 'provider-dot local'} /></label>
        {!health?.groq_enabled && <div className="agent-key-warning"><AlertTriangle size={16} /><div><strong>Groq connection required</strong><span>Add GROQ_API_KEY to the backend environment. The key stays server side and is never sent to Vercel.</span></div></div>}
        <div className="agent-run-footer"><span>{task.length}/3000 characters · {useResearch && health?.tavily_enabled ? 'Research enabled' : 'Local context only'}</span><Button icon={Bot} onClick={() => void onRun(task, useResearch)} disabled={busy || !health?.groq_enabled || task.trim().length < 3}>{busy ? 'Running workflow' : 'Run agent workflow'}</Button></div>
      </Card>
      <Card className="agent-pipeline-card" padding="lg"><div className="eyebrow">ORCHESTRATION</div><h2>LangGraph execution path</h2><div className="agent-pipeline">{[
        ['01', 'Plan', 'Select task and research strategy', <Bot size={16} />],
        ['02', 'Research', 'Tavily retrieves public context', <Search size={16} />],
        ['03', 'Reason', 'GPT OSS 120B structures findings', <BrainIcon />],
        ['04', 'Validate', 'Exact quotes and constraints checked', <ShieldCheck size={16} />],
        ['05', 'Review', 'Prepare human approval package', <ClipboardCheck size={16} />],
      ].map(([number, label, detail, icon]) => <div className="agent-pipeline-step" key={String(label)}><span>{number}</span><div className="agent-pipeline-icon">{icon as React.ReactNode}</div><div><strong>{label as string}</strong><small>{detail as string}</small></div><i /></div>)}</div><div className="agent-pipeline-note"><LockKeyhole size={14} /> Research is treated as external context. Only exact source evidence or client verified decisions can support confirmed scope.</div></Card>
    </div>
    {busy && <div className="agent-execution-overlay"><div className="agent-execution-card"><div className="agent-loader"><span /><span /><span /></div><strong>Running the scope workflow</strong><p>Planning the task, gathering context, reasoning through scenarios and checking evidence.</p><div className="agent-execution-steps"><span>Plan</span><i /><span>Research</span><i /><span>Reason</span><i /><span>Validate</span></div></div></div>}
    {run && <div className="agent-result-section">
      <div className="agent-result-header"><div><div className="eyebrow">LATEST REVIEW PACKAGE</div><h2>Agent findings</h2><p>{formatDate(run.created_at)} · {run.model} · {run.research_used ? 'Tavily research included' : 'Project context only'}</p></div><span className="agent-reviewed-pill"><ShieldCheck size={14} /> Review required</span></div>
      <Card className="agent-summary-card" padding="lg"><div><div className="eyebrow">SCOPE SYNTHESIS</div><p>{run.summary}</p></div><div className="agent-stage-track">{run.stages.map((stage) => <div key={stage.id} className="agent-stage"><span><Check size={12} /></span><strong>{stage.label}</strong><small>{stage.detail}</small></div>)}</div></Card>
      <div className="agent-result-metrics"><div><strong>{run.requirements.length}</strong><span>Requirements</span></div><div><strong>{run.risks.length}</strong><span>Failure paths</span></div><div><strong>{run.decisions.length}</strong><span>Decisions</span></div><div><strong>{run.sources.length}</strong><span>References</span></div></div>
      {agentVisualScenario && <Card className="visual-simulation-card agent-visual-simulation" padding="lg"><div className="visual-simulation-heading"><div><div className="eyebrow">AGENT GENERATED · WHAT IF</div><h2>Explore a counterfactual in 3D</h2><p>Switch branches and compare downstream scope. These paths are hypotheses, not approved requirements.</p></div><div className="agent-simulation-selector">{run.simulation_paths.slice(0, 4).map((path, index) => <button key={`${path.label}-${index}`} className={selectedSimulationIndex === index ? 'active' : ''} onClick={() => { setSelectedSimulationIndex(index); setSelectedSimulationPath('a') }}>Path {String(index + 1).padStart(2, '0')}</button>)}</div></div><div className="visual-path-switch"><button className={selectedSimulationPath === 'a' ? 'active' : ''} onClick={() => setSelectedSimulationPath('a')}>Interpretation A</button><button className={selectedSimulationPath === 'b' ? 'active' : ''} onClick={() => setSelectedSimulationPath('b')}>Interpretation B</button></div><ScopeSimulationVisual scenario={agentVisualScenario} selectedPath={selectedSimulationPath} previewActive /><div className="visual-path-detail"><span>{selectedSimulationPath === 'a' ? 'INTERPRETATION A' : 'INTERPRETATION B'}</span><strong>{selectedSimulationPath === 'a' ? agentVisualScenario.alternative_a : agentVisualScenario.alternative_b}</strong><p>Risk score {agentVisualScenario.severity}/5 · canonical project scope unchanged</p></div></Card>}
      <div className="agent-result-grid">
        <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">COUNTERFACTUALS</div><h2>Simulation branches</h2></div></div><div className="agent-simulation-branches">{run.simulation_paths.map((path, index) => <div className="agent-simulation-branch" key={`${path.label}-${index}`}><div className="branch-top"><span>PATH {String(index + 1).padStart(2, '0')}</span><b>{path.risk_score}/5 risk</b></div><strong>{path.label}</strong><p>{path.description}</p><div className="branch-risk-track"><i style={{ width: `${Math.max(8, Math.min(100, path.risk_score * 20))}%` }} /></div><ul>{(path.scope_changes || []).slice(0, 3).map((item: string) => <li key={item}>{item}</li>)}</ul></div>)}</div></Card>
        <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">DECISION QUEUE</div><h2>Ask the client next</h2></div></div>{run.decisions.length ? <div className="agent-decision-list">{run.decisions.slice(0, 8).map((decision, index) => <div key={`${decision.question}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{decision.question}</strong><p>{decision.why_it_matters}</p><small>Severity {decision.severity}/5 · Effort {decision.client_effort}/5 {decision.blocker ? '· Blocker' : ''}</small></div></div>)}</div> : <p className="muted">No additional decision questions were generated.</p>}</Card>
      </div>
      <div className="agent-result-grid agent-secondary-results">
        <Card padding="lg"><div className="eyebrow">REQUIREMENT REVIEW</div><h2>Evidence assessment</h2><div className="agent-requirement-list">{run.requirements.slice(0, 12).map((item, index) => <div key={`${item.title}-${index}`}><div><strong>{item.title}</strong><span className={`agent-evidence-state state-${item.evidence_assessment}`}>{String(item.evidence_assessment).replaceAll('_', ' ')}</span></div><p>{item.statement}</p>{item.source_quote && <blockquote>{item.source_quote}</blockquote>}{!item.source_quote_valid && <small>Needs human review. No exact source quote was validated.</small>}</div>)}</div></Card>
        <Card padding="lg"><div className="eyebrow">NEXT ACTIONS</div><h2>Recommended sequence</h2><div className="agent-action-list">{run.recommended_actions.map((action, index) => <div key={`${action.title}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span><div><strong>{action.title}</strong><p>{action.detail}</p></div><b className={`priority-${action.priority}`}>{action.priority}</b></div>)}</div><div className="agent-source-list"><div className="eyebrow">RESEARCH REFERENCES</div>{run.sources.length ? run.sources.map((source, index) => <a key={`${source.url}-${index}`} href={source.url} target="_blank" rel="noreferrer"><span>{source.title}</span><ExternalLink size={13} /></a>) : <p className="muted small-text">No external sources were used for this run.</p>}</div></Card>
      </div>
      <div className="agent-human-review-note"><ShieldCheck size={16} /><div><strong>Nothing was automatically committed to your confirmed brief.</strong><p>Review agent suggestions in the relevant requirement, clarification and assurance screens. This keeps speculative output separate from source confirmed and client verified scope.</p></div></div>
    </div>}
    {!run && <Card className="agent-empty-card"><Bot size={24} /><strong>No agent run yet</strong><p>Start with a full scope audit. Your last 20 review packages will be stored in this guest workspace.</p></Card>}
  </div>
}

function BrainIcon() {
  return <Sparkles size={16} />
}

function ClarificationPage({ project, queue, onRecordResponse, onVerify, onReject, onEffort, onPreview, onReopen, onNotApplicable, onRestore, busy }: {
  project: ProjectState; queue: QueueQuestion[]; onRecordResponse: (q: string, text: string, answer: string) => Promise<void>;
  onVerify: (q: string, responseId: string, answer: string) => Promise<void>; onReject: (q: string, responseId: string) => Promise<void>;
  onEffort: (q: string, effort: number, reason: string) => Promise<void>; onPreview: (q: string, answer: string) => Promise<any>; onReopen: (q: string) => Promise<void>;
  onNotApplicable: (q: string) => Promise<void>; onRestore: (q: string) => Promise<void>; busy: boolean
}) {
  const [tab, setTab] = useState('queue')
  const [filter, setFilter] = useState('all')
  const [effortQuestion, setEffortQuestion] = useState<string | null>(null)
  const [effortValue, setEffortValue] = useState(2)
  const [effortReason, setEffortReason] = useState('')
  const [previewQuestion, setPreviewQuestion] = useState(project.questions[0]?.id || '')
  const [previewAnswer, setPreviewAnswer] = useState('')
  const [previewResult, setPreviewResult] = useState<any>(null)
  const [previewBusy, setPreviewBusy] = useState(false)
  const [messageCopied, setMessageCopied] = useState(false)
  const queueWithVerified: QueueQuestion[] = [...queue, ...project.questions.filter((q) => q.status === 'verified' || q.status === 'not_applicable').map((q) => ({ ...q, rank: null, priority: 0, marginal_coverage: 0, new_scenario_ids: [], coverage_count: q.scenario_ids.length, explanation: q.status === 'verified' ? 'Previously verified by human review.' : q.resolution_note || 'Reviewed as not applicable.', prerequisites_met: true }))]
  const isDeferred = (q: QueueQuestion) => q.rank === null && !q.blocker && q.prerequisites_met && ['open', 'responded'].includes(q.status)
  const filteredQueue = queueWithVerified.filter((q) => (filter === 'all' && q.status !== 'not_applicable' && !isDeferred(q)) || (filter === 'blockers' && q.blocker && q.status !== 'verified' && q.status !== 'not_applicable') || (filter === 'review' && q.status === 'responded') || (filter === 'verified' && q.status === 'verified') || (filter === 'deferred' && isDeferred(q)) || (filter === 'not_applicable' && q.status === 'not_applicable'))
  const openCount = project.questions.filter((q) => !['verified', 'not_applicable'].includes(q.status)).length
  const verifiedCount = project.questions.filter((q) => q.status === 'verified').length
  const pendingCount = project.responses.filter((r) => r.status === 'pending_review').length
  const history = project.activities.filter((a) => ['verified', 'response', 'reopened', 'revision', 'applicability'].includes(a.type))
  useEffect(() => {
    const handleReopen = (event: Event) => { const custom = event as CustomEvent<string>; void onReopen(custom.detail) }
    window.addEventListener('briefready:reopen', handleReopen)
    return () => window.removeEventListener('briefready:reopen', handleReopen)
  }, [onReopen])
  const runImpact = async () => {
    if (!previewQuestion || !previewAnswer.trim()) return
    setPreviewBusy(true)
    try { setPreviewResult(await onPreview(previewQuestion, previewAnswer)) } finally { setPreviewBusy(false) }
  }
  const prepareClientMessage = async () => {
    const open = queue.filter((q) => q.status !== 'verified' && q.status !== 'not_applicable' && q.prerequisites_met)
    const message = `Hi ${project.client || 'there'},\n\nTo finalise the project scope for ${project.name}, could you help confirm a few decisions?\n\n${open.map((q, index) => `${index + 1}. ${q.text}`).join('\n\n')}\n\nThese answers will help us prepare an accurate estimate and delivery brief. Thanks.`
    try { await navigator.clipboard.writeText(message); setMessageCopied(true); window.setTimeout(() => setMessageCopied(false), 2500) } catch { setMessageCopied(false) }
  }
  if (!project.analysed) return <div className="page-content"><SectionHeading title="Adaptive clarification centre" description="Prioritise applicable decisions and record verified client responses." /><EmptyState icon={FileQuestion} title="No clarification queue yet" detail="Analyse the request first. Questions will be linked to evidence, scenarios and dependencies." /></div>
  return <div className="page-content">
    <SectionHeading eyebrow="CLARIFY" title="Adaptive clarification centre" description="Ask fewer unnecessary questions. Resolve the highest impact decisions in the right order." action={<Button variant="secondary" icon={ClipboardCopy} onClick={prepareClientMessage}>{messageCopied ? 'Message copied' : 'Prepare client message'}</Button>} />
    <div className="clarification-banner"><div><span className="banner-kicker">DEPENDENCY AWARE CLARIFICATION</span><h2>Resolve uncertainty without creating more back and forth.</h2><p>Mandatory blockers first. Other questions are ranked by the new risk coverage they unlock per answer effort.</p></div><div className="clarification-stats"><div><strong>{openCount}</strong><span>Open decisions</span></div><div><strong>{pendingCount}</strong><span>For review</span></div><div><strong>{verifiedCount}</strong><span>Verified</span></div></div></div>
    <div className="clarification-tabs">{[
      ['queue', 'Smart question queue', FileQuestion], ['graph', 'Decision graph', GitBranch], ['impact', 'Impact simulator', Zap], ['responses', 'Client responses', Users], ['history', 'Resolution history', FileClock],
    ].map(([id, label, Icon]) => { const TabIcon = Icon as typeof Activity; return <button key={id as string} className={tab === id ? 'active' : ''} onClick={() => setTab(id as string)}><TabIcon size={14} />{label as string}{id === 'responses' && pendingCount > 0 && <b>{pendingCount}</b>}</button> })}</div>
    {tab === 'queue' && <div className="clarification-content"><div className="queue-toolbar"><div><h2>Minimum practical clarification set</h2><p>Applicable decisions ranked against uncovered scenarios.</p></div><div className="segmented-filters">{[['all', 'All'], ['blockers', 'Blockers'], ['review', 'For review'], ['deferred', 'Deferred'], ['verified', 'Verified'], ['not_applicable', 'Not applicable']].map(([id, label]) => <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div></div><div className="queue-layout"><div className="question-stack">{filteredQueue.map((q) => <QuestionResponseEditor key={q.id} question={q} responses={project.responses} onRecord={(text, answer) => onRecordResponse(q.id, text, answer)} onVerify={(responseId, answer) => onVerify(q.id, responseId, answer)} onReject={(responseId) => onReject(q.id, responseId)} onNotApplicable={onNotApplicable} onRestore={onRestore} busy={busy} />)}{filteredQueue.length === 0 && <EmptyState icon={CheckCheck} title="No questions in this view" detail="Change the filter or continue to the next stage." />}</div><aside className="queue-sidebar"><Card><div className="eyebrow">EXPLAINABLE PRIORITY</div><h3>Why this order?</h3><p>Each unresolved scenario contributes its severity once. Covered scenarios add no further value to lower ranked questions.</p><div className="formula-box"><span>Marginal weighted risk coverage</span><strong>Σ severity of new risks</strong><i>÷</i><strong>Answer effort</strong></div><div className="score-guide"><strong>Scoring guide</strong><div><span>1</span> Quick fact, no lookup</div><div><span>2</span> Simple known choice</div><div><span>3</span> Check one document or person</div><div><span>4</span> Multi input research or coordination</div><div><span>5</span> Decision maker alignment or formal review</div></div></Card><Card><div className="eyebrow">EFFORT OVERRIDE</div><h3>Reflect the client effort</h3><p>Proposed effort is an estimate. Adjust it when the client needs research or coordination.</p>{project.questions.filter((q) => q.status === 'open').slice(0, 3).map((q) => <button className="effort-row" key={q.id} onClick={() => { setEffortQuestion(q.id); setEffortValue(q.effort); setEffortReason(q.effort_override_reason) }}><span>{q.category}</span><strong>{q.effort}/5</strong><ChevronRight size={14} /></button>)}</Card></aside></div></div>}
    {tab === 'graph' && <div className="graph-panel"><div className="panel-intro"><div><h2>Conditional decision graph</h2><p>Trace requirements to client decisions, prerequisites and downstream failure scenarios.</p></div><span className="micro-label">{project.questions.length} decisions mapped</span></div><DecisionGraph project={project} /><div className="graph-note"><Info size={14} /> The graph represents the current project state. Hypothetical previews do not create or change nodes.</div></div>}
    {tab === 'impact' && <div className="impact-layout"><Card padding="lg"><div className="eyebrow">CLARIFICATION IMPACT SIMULATOR</div><h2>Explore an answer before recording it</h2><p className="muted">The preview shows likely scope effects without promoting the answer to verified evidence.</p><div className="form-field"><label>Decision</label><select className="text-input" value={previewQuestion} onChange={(e) => { setPreviewQuestion(e.target.value); setPreviewResult(null) }}>{project.questions.map((q) => <option key={q.id} value={q.id}>{q.category}: {q.text}</option>)}</select></div><div className="form-field"><label>Hypothetical answer</label><textarea className="text-area" value={previewAnswer} onChange={(e) => { setPreviewAnswer(e.target.value); setPreviewResult(null) }} placeholder="Enter a possible client answer" /></div><Button icon={Zap} onClick={runImpact} disabled={previewBusy || !previewAnswer.trim()}>{previewBusy ? 'Simulating' : 'Preview impact'}</Button></Card><Card padding="lg"><div className="eyebrow">SIMULATION OUTPUT</div>{previewResult ? <><div className="simulation-result-heading"><Sparkles size={16} /><strong>Hypothetical effect</strong></div>{previewResult.impact.map((item: string, index: number) => <div className="impact-item" key={index}><span>{index + 1}</span>{item}</div>)}<div className="isolated-note"><LockKeyhole size={14} /> This simulation did not change project state.</div></> : <EmptyState icon={Zap} title="No preview generated" detail="Choose a decision, enter an answer and inspect its likely impact." />}</Card></div>}
    {tab === 'responses' && <div className="response-history"><div className="panel-intro"><div><h2>Client response review</h2><p>Capture the client reply, separate its interpretation and approve it before changing the brief.</p></div><span className="micro-label">{pendingCount} awaiting review</span></div>{project.responses.length ? project.responses.map((response) => { const question = project.questions.find((q) => q.id === response.question_id); return <Card key={response.id} className="response-history-card"><div className="response-history-top"><div><span className="eyebrow">{question?.category || 'Client response'}</span><h3>{question?.text}</h3></div><StatusPill status={response.status} /></div><blockquote>“{response.text}”</blockquote><div className="response-history-bottom"><span>Recorded {formatDate(response.created_at)}</span><span>Interpretation: {response.selected_answer || 'Pending'}</span></div></Card> }) : <EmptyState icon={Users} title="No client replies captured" detail="Record a response from the smart question queue to review it here." />}</div>}
    {tab === 'history' && <div className="history-panel"><div className="panel-intro"><div><h2>Resolution history</h2><p>Follow decisions, conflicts, reopened questions and reviewed scope changes over time.</p></div><span className="micro-label">{history.length} events</span></div><ActivityList items={history} />{project.questions.filter((q) => q.status === 'verified').length > 0 && <Card><div className="eyebrow">VERIFIED DECISIONS</div>{project.questions.filter((q) => q.status === 'verified').map((q) => <div className="verified-history-row" key={q.id}><BadgeCheck size={15} /><div><strong>{q.category}</strong><span>{q.selected_answer}</span><small>{formatDate(q.verified_at)}</small></div><Button size="sm" variant="ghost" onClick={() => onReopen(q.id)}>Reopen</Button></div>)}</Card>}</div>}
    <Modal open={!!effortQuestion} title="Adjust client answer effort" onClose={() => setEffortQuestion(null)}>
      <div className="modal-body"><p className="muted">Set the effort required from the client and explain the override. Both the proposed and final scores remain visible in the decision record.</p><label className="field-label">Answer effort</label><div className="effort-selector">{[1, 2, 3, 4, 5].map((value) => <button key={value} className={effortValue === value ? 'active' : ''} onClick={() => setEffortValue(value)}>{value}</button>)}</div><label className="field-label">Reason for override</label><textarea className="text-area" value={effortReason} onChange={(e) => setEffortReason(e.target.value)} placeholder="Example: requires approval from the finance lead" /><div className="modal-actions"><Button variant="secondary" onClick={() => setEffortQuestion(null)}>Cancel</Button><Button onClick={async () => { if (effortQuestion && effortReason.trim()) { await onEffort(effortQuestion, effortValue, effortReason); setEffortQuestion(null) } }} disabled={!effortReason.trim()}>Save effort</Button></div></div>
    </Modal>
  </div>
}

function BriefEditor({ project, onSave, onExport, busy }: { project: ProjectState; onSave: (brief: BriefSection) => Promise<void>; onExport: () => Promise<void>; busy: boolean }) {
  const [brief, setBrief] = useState<BriefSection>(project.brief)
  useEffect(() => setBrief(project.brief), [project.id, project.brief])
  const update = (key: keyof BriefSection, value: any) => setBrief((current) => ({ ...current, [key]: value }))
  const field = (label: string, key: keyof BriefSection, placeholder: string, multiline = true) => <div className="form-field"><label>{label}</label>{multiline ? <textarea className="text-area" value={String(brief[key] ?? '')} onChange={(e) => update(key, e.target.value)} placeholder={placeholder} /> : <input className="text-input" value={String(brief[key] ?? '')} onChange={(e) => update(key, e.target.value)} placeholder={placeholder} />}</div>
  const toggleDeliverable = (id: string) => update('deliverables', brief.deliverables.map((item) => item.id === id ? { ...item, checked: !item.checked } : item))
  const confirmedRequirements = project.requirements.filter((r) => r.status === 'confirmed' && ['source_confirmed', 'client_verified'].includes(r.evidence_state))
  const pendingRequirements = project.requirements.filter((r) => !(r.status === 'confirmed' && ['source_confirmed', 'client_verified'].includes(r.evidence_state)))
  const pendingQuestions = project.questions.filter((q) => !['verified', 'not_applicable'].includes(q.status))
  return <div className="brief-editor-grid"><Card className="brief-editor-card" padding="lg"><div className="editor-toolbar"><div><div className="eyebrow">EDITABLE PROJECT BRIEF</div><h2>{project.name}</h2><p>Draft created from evidence supported requirements. Review every section before sharing.</p></div><div className="editor-actions"><Button variant="secondary" icon={Download} onClick={onExport}>Export Markdown</Button><Button icon={Check} onClick={() => onSave(brief)} disabled={busy}>Save version</Button></div></div><div className="brief-meta-grid"><div><span>CLIENT</span><strong>{project.client || 'To be confirmed'}</strong></div><div><span>PROJECT TYPE</span><strong>{project.project_type}</strong></div><div><span>REVISION</span><strong>v{project.versions.length + 1}</strong></div></div>{field('Project summary', 'summary', 'Describe the project purpose.')}{field('Objectives', 'objectives', 'What outcome should the project achieve.')}
      <div className="form-field"><label>Confirmed scope <span className="field-lock-label"><LockKeyhole size={11} /> Evidence locked</span></label><div className="scope-locked-list">{confirmedRequirements.length ? confirmedRequirements.map((r) => <div className="scope-locked-row" key={r.id}><span>{r.title}</span><small>{r.evidence_state === 'client_verified' ? 'Client verified' : 'Source confirmed'}</small></div>) : <p className="muted small-text">No requirements have evidence strong enough to enter confirmed scope.</p>}</div><p className="helper-text">This section is generated from exact source evidence and human verified client decisions. Edit the source requirement or resolve its question to change it.</p></div>
      <div className="form-field"><label>Deliverables checklist</label><div className="deliverable-editor">{brief.deliverables.map((item) => <div className="deliverable-edit-row" key={item.id}><label className="check-row"><input type="checkbox" checked={item.checked} onChange={() => toggleDeliverable(item.id)} /><span>{item.title}</span></label><StatusPill status={item.status} compact /></div>)}{!brief.deliverables.length && <p className="muted small-text">Deliverables appear after analysis.</p>}</div></div>
      <div className="form-field"><label>Pending decisions <span className="field-lock-label"><LockKeyhole size={11} /> Automatically tracked</span></label><div className="pending-decision-list">{pendingRequirements.map((r) => <div key={r.id}><strong>{r.title}</strong><span>{r.description}</span></div>)}{pendingQuestions.map((q) => <div key={q.id}><strong>{q.category}</strong><span>{q.text}</span></div>)}{!pendingRequirements.length && !pendingQuestions.length && <p className="muted small-text">No open decisions remain.</p>}</div></div>{field('Exclusions', 'exclusions', 'List confirmed items that are outside the agreed project boundary.')}{field('Assumptions', 'assumptions', 'Record assumptions separately from confirmed scope.')}{field('Acceptance criteria', 'acceptance_criteria', 'How will the client decide that the work is complete?')}
      <div className="brief-two-fields"><div className="form-field"><label>Timeline</label><input className="text-input" value={brief.timeline} onChange={(e) => update('timeline', e.target.value)} /></div><div className="form-field"><label>Responsibilities</label><input className="text-input" value={brief.responsibilities} onChange={(e) => update('responsibilities', e.target.value)} /></div></div><div className="editor-bottom"><span className="helper-text">Saving creates a new immutable version snapshot.</span><Button onClick={() => onSave(brief)} disabled={busy}>Save brief and version</Button></div></Card>
    <aside className="brief-preview"><Card padding="lg"><div className="eyebrow">LIVE BRIEF PREVIEW</div><div className="preview-document"><div className="preview-doc-brand">BRIEFREADY <span>PROJECT SCOPE</span></div><h2>{project.name}</h2><p className="preview-client">{project.client || 'Client to be confirmed'} · {project.project_type}</p><h3>Project summary</h3><p>{brief.summary || 'To be confirmed'}</p><h3>Confirmed scope</h3>{confirmedRequirements.length ? <ul className="preview-scope-list">{confirmedRequirements.map((r) => <li key={r.id}><strong>{r.title}</strong><span>{r.description}</span></li>)}</ul> : <p>No confirmed requirements yet.</p>}<h3>Deliverables</h3>{brief.deliverables.map((item) => <div className="preview-check" key={item.id}><span>{item.checked ? '✓' : '○'}</span>{item.title}</div>)}<h3>Pending decisions</h3>{pendingQuestions.length || pendingRequirements.length ? <ul className="preview-scope-list">{pendingRequirements.map((r) => <li key={r.id}><strong>{r.title}</strong><span>{r.description}</span></li>)}{pendingQuestions.map((q) => <li key={q.id}><strong>{q.category}</strong><span>{q.text}</span></li>)}</ul> : <p>None recorded</p>}<div className="preview-warning"><AlertTriangle size={14} /> Items without verified evidence remain outside confirmed scope.</div></div></Card><Card><div className="eyebrow">ASSUMPTION FIREWALL</div>{[
      ['Source confirmed', project.requirements.filter((r) => r.evidence_state === 'source_confirmed').length, 'firewall-source'],
      ['Client verified', project.requirements.filter((r) => r.evidence_state === 'client_verified').length, 'firewall-client'],
      ['AI proposed', project.requirements.filter((r) => r.evidence_state === 'ai_proposed').length, 'firewall-ai'],
      ['Unresolved', project.requirements.filter((r) => r.evidence_state === 'unresolved').length, 'firewall-unresolved'],
    ].map(([label, count, color]) => <div className="firewall-row" key={label as string}><span className={`firewall-dot ${color}`} />{label as string}<strong>{count as number}</strong></div>)}</Card></aside></div>
}

function ValidationPanel({ project, readinessData, onNavigate }: { project: ProjectState; readinessData: ReadinessData | null; onNavigate: (page: Page) => void }) {
  const counts = [
    ['Source confirmed', project.requirements.filter((r) => r.evidence_state === 'source_confirmed').length, 'firewall-source'],
    ['Client verified', project.requirements.filter((r) => r.evidence_state === 'client_verified').length, 'firewall-client'],
    ['AI proposed', project.requirements.filter((r) => r.evidence_state === 'ai_proposed').length, 'firewall-ai'],
    ['Unresolved', project.requirements.filter((r) => r.evidence_state === 'unresolved').length, 'firewall-unresolved'],
  ]
  return <div className="validation-layout"><div className="validation-gates">{readinessData ? <><GateCard title="Estimate readiness" gate={readinessData.gates.estimate} icon={Target} /><GateCard title="Development readiness" gate={readinessData.gates.development} icon={Boxes} /></> : <div className="inline-loading">Loading readiness…</div>}</div><div className="validation-columns"><Card><div className="card-heading"><div><div className="eyebrow">EVIDENCE CLASSIFICATION</div><h2>Assumption firewall</h2><p>Only two evidence states are eligible for confirmed scope.</p></div></div>{counts.map(([label, count, color]) => <div className="firewall-row" key={label as string}><span className={`firewall-dot ${color}`} />{label as string}<strong>{count as number}</strong></div>)}<div className="firewall-rule"><ShieldCheck size={15} /> AI proposed and unresolved claims are excluded from confirmed scope.</div></Card><Card><div className="card-heading"><div><div className="eyebrow">SCOPE CONSISTENCY</div><h2>Validation checks</h2><p>These checks validate scope integrity, not software execution.</p></div><span className="micro-label">{readinessData?.checks.length || 0} checks</span></div><div className="consistency-list">{readinessData?.checks.map((check) => <div className="consistency-row" key={check.id}><span className={cn('consistency-icon', check.severity)}>{check.severity === 'success' ? <Check size={14} /> : <AlertTriangle size={14} />}</span><div><strong>{check.title}</strong><p>{check.detail}</p></div></div>)}</div></Card></div><div className="validation-bottom"><Card><div className="card-heading"><div><div className="eyebrow">OPEN BLOCKERS</div><h2>Decisions still required</h2></div><Button variant="secondary" size="sm" onClick={() => onNavigate('clarification')}>Resolve decisions <ArrowRight size={13} /></Button></div>{project.questions.filter((q) => q.status !== 'verified' && q.status !== 'not_applicable').map((q) => <div className="blocker-row" key={q.id}><span className={q.blocker ? 'blocker-critical' : 'blocker-normal'}>{q.blocker ? <AlertTriangle size={14} /> : <CircleHelp size={14} />}</span><div><strong>{q.category}</strong><p>{q.text}</p></div><StatusPill status={q.status} compact /></div>)}{project.questions.every((q) => q.status === 'verified' || q.status === 'not_applicable') && <p className="muted">All current clarification questions are resolved.</p>}</Card></div></div>
}

function RevisionsPanel({ project, onReview, busy }: { project: ProjectState; onReview: (id: string, approved: boolean) => Promise<void>; busy: boolean }) {
  const proposals = project.revision_proposals
  return <div className="revision-panel"><div className="panel-intro"><div><h2>Self healing brief revisions</h2><p>Review the downstream changes created when a verified client decision affects the agreed scope.</p></div><span className="micro-label">{proposals.filter((p) => p.status === 'pending').length} pending</span></div>{proposals.length ? proposals.map((proposal) => <Card key={proposal.id} className="revision-card"><div className="revision-top"><div><div className="eyebrow">CHANGE PROPOSAL</div><h3>{proposal.title}</h3></div><StatusPill status={proposal.status} /></div><p>{proposal.reason}</p><div className="revision-impact"><span><GitBranch size={13} /> {proposal.affected_requirement_ids.length} requirements affected</span><span><ShieldAlert size={13} /> {proposal.affected_scenario_ids.length} scenarios linked</span></div>{proposal.status === 'pending' && <div className="revision-actions"><Button variant="secondary" onClick={() => onReview(proposal.id, false)} disabled={busy}>Dismiss proposal</Button><Button icon={CheckCheck} onClick={() => onReview(proposal.id, true)} disabled={busy}>Approve revision</Button></div>}{proposal.status !== 'pending' && <p className="helper-text">Reviewed {formatDate(proposal.reviewed_at)}</p>}</Card>) : <EmptyState icon={GitCommitHorizontal} title="No revision proposals yet" detail="When a client decision is verified, BriefReady traces the affected scope and proposes a revision for approval." />}</div>
}

function VersionsPanel({ project, onSaveVersion, busy }: { project: ProjectState; onSaveVersion: () => Promise<void>; busy: boolean }) {
  const [selectedVersion, setSelectedVersion] = useState<string | null>(project.versions[0]?.id || null)
  useEffect(() => { if (!project.versions.some((v) => v.id === selectedVersion)) setSelectedVersion(project.versions[0]?.id || null) }, [project.versions, selectedVersion])
  const selected = project.versions.find((v) => v.id === selectedVersion)
  return <div className="versions-layout"><Card><div className="card-heading"><div><div className="eyebrow">IMMUTABLE SNAPSHOTS</div><h2>Version history</h2><p>Compare the scope record before and after each approved decision.</p></div><Button variant="secondary" size="sm" icon={GitCommitHorizontal} onClick={onSaveVersion} disabled={busy}>Save checkpoint</Button></div>{project.versions.length ? <div className="version-list">{project.versions.map((version) => <button className={cn('version-row', selectedVersion === version.id && 'selected')} key={version.id} onClick={() => setSelectedVersion(version.id)}><span className="version-number">v{version.version}</span><span className="version-copy"><strong>{version.label}</strong><small>{version.note}</small><time>{formatDate(version.created_at)}</time></span><StatusPill status={version.source === 'approved_revision' ? 'approved' : version.source === 'verified_decision' ? 'verified' : 'confirmed'} compact /><ChevronRight size={15} /></button>)}</div> : <EmptyState icon={FileClock} title="No saved versions" detail="Initial analysis and brief saves create version snapshots." />}</Card><Card><div className="eyebrow">VERSION INSPECTOR</div>{selected ? <><h2>{selected.label}</h2><p className="muted">Version {selected.version} · {formatDate(selected.created_at)}</p><div className="snapshot-stat"><strong>{selected.snapshot.requirements?.length || 0}</strong><span>Requirements</span></div><div className="snapshot-stat"><strong>{selected.snapshot.questions?.length || 0}</strong><span>Questions</span></div><div className="snapshot-stat"><strong>{selected.snapshot.scenarios?.length || 0}</strong><span>Failure scenarios</span></div><p className="snapshot-note">{selected.note}</p><p className="helper-text">Snapshots are retained as history. Restoring an older version is intentionally a reviewed action, not an automatic rollback.</p></> : <p className="muted">Select a version to inspect its saved scope record.</p>}</Card></div>
}

function AssurancePage({ project, readinessData, onSaveBrief, onExport, onReviewRevision, onSaveVersion, onNavigate, busy }: {
  project: ProjectState; readinessData: ReadinessData | null; onSaveBrief: (brief: BriefSection) => Promise<void>; onExport: () => Promise<void>;
  onReviewRevision: (id: string, approved: boolean) => Promise<void>; onSaveVersion: () => Promise<void>; onNavigate: (page: Page) => void; busy: boolean
}) {
  const [tab, setTab] = useState('editor')
  if (!project.analysed) return <div className="page-content"><SectionHeading title="Scope assurance and brief compiler" description="Validate the evidence and compile a reviewed project brief." /><EmptyState icon={ClipboardCheck} title="Analysis required" detail="Analyse the request before compiling the brief." /></div>
  return <div className="page-content"><SectionHeading eyebrow="VALIDATE AND FINALISE" title="Scope assurance and brief compiler" description="Keep unsupported claims out of confirmed scope. Estimate readiness and development readiness are assessed separately." action={<Button variant="secondary" icon={Download} onClick={onExport}>Export brief</Button>} /><div className="assurance-tabs">{[['editor', 'Brief editor', FileText], ['validation', 'Readiness and checks', ShieldCheck], ['revisions', 'Revision proposals', GitCommitHorizontal], ['versions', 'Version history', FileClock]].map(([id, label, Icon]) => { const TabIcon = Icon as typeof FileText; return <button key={id as string} className={tab === id ? 'active' : ''} onClick={() => setTab(id as string)}><TabIcon size={14} />{label as string}{id === 'revisions' && project.revision_proposals.filter((p) => p.status === 'pending').length > 0 && <b>{project.revision_proposals.filter((p) => p.status === 'pending').length}</b>}</button> })}</div>{tab === 'editor' && <BriefEditor project={project} onSave={onSaveBrief} onExport={onExport} busy={busy} />}{tab === 'validation' && <ValidationPanel project={project} readinessData={readinessData} onNavigate={onNavigate} />}{tab === 'revisions' && <RevisionsPanel project={project} onReview={onReviewRevision} busy={busy} />}{tab === 'versions' && <VersionsPanel project={project} onSaveVersion={onSaveVersion} busy={busy} />}</div>
}

function SettingsPage({ project, health, onReset, onDelete, busy }: { project: ProjectState; health: { ai_enabled: boolean; model: string | null; groq_enabled?: boolean; tavily_enabled?: boolean; agent_model?: string } | null; onReset: () => Promise<void>; onDelete: () => Promise<void>; busy: boolean }) {
  return <div className="page-content"><SectionHeading eyebrow="WORKSPACE SETTINGS" title="Project settings" description="Manage project data, provider status and the evidence record." /><div className="settings-grid"><Card padding="lg"><div className="eyebrow">PROJECT DETAILS</div><h2>{project.name}</h2><div className="settings-detail-grid"><div><span>Client</span><strong>{project.client || 'Not specified'}</strong></div><div><span>Project type</span><strong>{project.project_type}</strong></div><div><span>Created</span><strong>{formatDate(project.created_at)}</strong></div><div><span>Last updated</span><strong>{formatDate(project.updated_at)}</strong></div><div><span>Current revision</span><strong>{project.revision}</strong></div><div><span>Access mode</span><strong>Guest session</strong></div></div></Card><Card padding="lg"><div className="eyebrow">AI ANALYSIS</div><h2>Provider status</h2><div className="provider-status"><span className={health?.ai_enabled ? 'provider-dot online' : 'provider-dot local'} />{health?.groq_enabled ? 'Groq GPT OSS 120B is configured' : health?.ai_enabled ? 'AI provider is configured' : 'Local rules are active'}</div><p>{health?.groq_enabled ? `The agent workflow uses ${health.agent_model || 'openai/gpt-oss-120b'} through Groq. Exact source evidence is validated by the API before use.` : health?.ai_enabled ? `Configured provider: ${health.model || 'AI'}. Exact source evidence is validated by the API.` : 'No provider key is configured. BriefReady uses its deterministic rule engine and keeps API keys out of the browser.'}</p><div className="privacy-note"><LockKeyhole size={15} /><div><strong>Data handling</strong><p>Project data is isolated by a random guest workspace ID stored in this browser. Production deployments use managed PostgreSQL; local development may use SQLite. Raw request text is not written to application logs. When Groq is enabled, the original request and agent task are sent to Groq for analysis. When Tavily is enabled, bounded public research queries are sent to Tavily. Do not submit confidential client material unless your client has approved provider processing.</p></div></div><p className="helper-text">Default retention is 30 days from the last project update. Expired projects are purged on API startup. Deleting browser storage loses access to this guest workspace; there is no account recovery because login is intentionally disabled.</p></Card><Card className="danger-zone" padding="lg"><div className="eyebrow">DATA CONTROLS</div><h2>Reset or delete this project</h2><p>Reset clears all derived requirements, responses, evidence, decision graph state and versions while keeping the original request. Delete removes the project record from the database.</p><div className="danger-actions"><Button variant="secondary" icon={RotateCcw} onClick={onReset} disabled={busy}>Reset project data</Button><Button variant="danger" icon={Trash2} onClick={onDelete} disabled={busy}>Delete project</Button></div></Card></div></div>
}

function NewProjectForm({ onCreate, busy, onCancel }: { onCreate: (data: { name: string; client: string; project_type: string; request_text: string }) => Promise<void>; busy: boolean; onCancel: () => void }) {
  const [name, setName] = useState('')
  const [client, setClient] = useState('')
  const [projectType, setProjectType] = useState('Website')
  const [request, setRequest] = useState('')
  return <form className="modal-body" onSubmit={(e) => { e.preventDefault(); void onCreate({ name, client, project_type: projectType, request_text: request }) }}><p className="muted">Start with one client request. The first version focuses on common website projects and a single active workspace.</p><label className="field-label">Project name</label><input required className="text-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Example: BloomCart website" /><label className="field-label">Client name</label><input className="text-input" value={client} onChange={(e) => setClient(e.target.value)} placeholder="Business or client" /><label className="field-label">Project type</label><select className="text-input" value={projectType} onChange={(e) => setProjectType(e.target.value)}><option>Website</option><option>Web application</option><option>Mobile application</option><option>Software project</option></select><label className="field-label">Original client request</label><textarea required minLength={20} className="text-area large-area" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Paste the original client message exactly as received." /><div className="modal-actions"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button type="submit" icon={Plus} disabled={busy || request.trim().length < 20}>{busy ? 'Creating' : 'Create workspace'}</Button></div></form>
}

function App() {
  const [project, setProject] = useState<ProjectState | null>(null)
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [readinessData, setReadinessData] = useState<ReadinessData | null>(null)
  const [queue, setQueue] = useState<QueueQuestion[]>([])
  const [health, setHealth] = useState<{ ai_enabled: boolean; model: string | null; groq_enabled: boolean; tavily_enabled: boolean; agent_model: string } | null>(null)
  const [page, setPage] = useState<Page>('workspace')
  const [persona, setPersona] = useState<Persona>('Freelancer')
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' | 'info' } | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)

  const notify = useCallback((message: string, kind: 'success' | 'error' | 'info' = 'success') => setToast({ message, kind }), [])

  const loadSupplemental = useCallback(async (id: string) => {
    try {
      const [gateData, queueData] = await Promise.all([api.readiness(id), api.queue(id)])
      setReadinessData(gateData)
      setQueue(queueData)
    } catch (err) {
      setReadinessData(null)
      setQueue([])
      notify(err instanceof Error ? err.message : 'Unable to load project analysis.', 'error')
    }
  }, [notify])

  const loadProject = useCallback(async (id: string) => {
    const current = await api.getProject(id)
    setProject(current)
    await loadSupplemental(id)
    return current
  }, [loadSupplemental])

  const refreshProjects = useCallback(async () => {
    setProjects(await api.listProjects())
  }, [])

  useEffect(() => {
    let active = true
    const init = async () => {
      try {
        const [healthData, list] = await Promise.all([api.health(), api.listProjects()])
        if (!active) return
        setHealth(healthData)
        setProjects(list)
        if (list.length) {
          const current = await api.getProject(list[0].id)
          if (!active) return
          setProject(current)
          await loadSupplemental(current.id)
        } else {
          let sample = await api.createSample()
          sample = await api.analyse(sample.id)
          if (!active) return
          setProject(sample)
          await refreshProjects()
          await loadSupplemental(sample.id)
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'BriefReady could not connect to its API.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => { active = false }
  }, [loadSupplemental, refreshProjects])

  useEffect(() => {
    const handleNavigate = (event: Event) => setPage((event as CustomEvent<Page>).detail)
    window.addEventListener('briefready:navigate', handleNavigate)
    return () => window.removeEventListener('briefready:navigate', handleNavigate)
  }, [])

  const runAction = useCallback(async <T,>(action: () => Promise<T>, successMessage?: string): Promise<T | undefined> => {
    setBusy(true)
    try {
      const result = await action()
      if (successMessage) notify(successMessage)
      if (project?.id) {
        await loadProject(project.id)
        await refreshProjects()
      }
      return result
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The action could not be completed.', 'error')
      return undefined
    } finally {
      setBusy(false)
    }
  }, [project?.id, loadProject, refreshProjects, notify])

  const handleAnalyse = async (requestText: string) => {
    if (!project) return
    setBusy(true)
    try {
      await api.updateProject(project.id, { request_text: requestText })
      await api.analyse(project.id)
      await loadProject(project.id)
      await refreshProjects()
      notify('Request analysed. Evidence and decisions are ready to review.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Analysis could not be completed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleRequirementUpdate = async (id: string, data: Record<string, unknown>) => {
    await runAction(() => api.updateRequirement(project!.id, id, data), 'Requirement review saved.')
  }

  const handleRecordResponse = async (questionId: string, text: string, answer: string) => {
    await runAction(() => api.recordResponse(project!.id, questionId, text, answer), 'Response saved for human review.')
  }

  const handleVerify = async (questionId: string, responseId: string, answer: string) => {
    await runAction(() => api.verifyResponse(project!.id, questionId, responseId, answer, 'Reviewed and approved in the project workspace.'), 'Decision verified. Linked scope checks have been updated.')
  }

  const handleReject = async (questionId: string, responseId: string) => {
    await runAction(() => api.verifyResponse(project!.id, questionId, responseId, '', 'Please provide a clearer decision.', false), 'Response returned for clarification.')
  }

  const handleEffort = async (questionId: string, effort: number, reason: string) => {
    await runAction(() => api.updateEffort(project!.id, questionId, effort, reason), 'Client effort score updated and reason recorded.')
  }

  const handleNotApplicable = async (questionId: string) => {
    if (!project) return
    const reason = window.prompt('Record why this decision does not apply to the agreed project scope.', 'Reviewed as outside this project scope.')
    if (!reason?.trim()) return
    await runAction(() => api.updateApplicability(project.id, questionId, 'not_applicable', reason.trim()), 'Decision marked not applicable. Its review note remains in the project history.')
  }

  const handleRestoreQuestion = async (questionId: string) => {
    if (!project) return
    await runAction(() => api.updateApplicability(project.id, questionId, 'applicable', 'Restored for clarification after scope review.'), 'Decision returned to the active clarification queue.')
  }

  const handlePreview = async (questionId: string, answer: string) => {
    if (!project) return null
    try { return await api.previewAnswer(project.id, questionId, answer) } catch (err) { notify(err instanceof Error ? err.message : 'Preview failed.', 'error'); return null }
  }

  const handleAgentRun = async (task: string, useResearch: boolean) => {
    if (!project) return
    setBusy(true)
    try {
      const result = await api.runAgent(project.id, task, useResearch)
      setProject(result.project)
      await refreshProjects()
      await loadSupplemental(project.id)
      notify('Agent workflow completed. Review package saved to this guest workspace.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Agent workflow failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveBrief = async (brief: BriefSection) => {
    if (!project) return
    await runAction(() => api.updateBrief(project.id, brief, 'Saved a reviewed editable project brief.'), 'Brief saved as a new version.')
  }

  const handleExport = async () => {
    if (!project) return
    try {
      const result = await api.exportMarkdown(project.id)
      const blob = new Blob([result.markdown], { type: 'text/markdown;charset=utf-8' })
      const href = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = href
      anchor.download = result.filename
      anchor.click()
      URL.revokeObjectURL(href)
      notify('Markdown brief exported.')
    } catch (err) { notify(err instanceof Error ? err.message : 'Export failed.', 'error') }
  }

  const handleRevisionReview = async (id: string, approved: boolean) => {
    await runAction(() => api.reviewRevision(project!.id, id, approved, approved ? 'Human approved the brief revision.' : 'Revision dismissed after review.'), approved ? 'Brief revision approved and versioned.' : 'Revision dismissed.')
  }

  const handleSaveVersion = async () => {
    if (!project) return
    await runAction(() => api.createVersion(project.id, 'Manual scope checkpoint.'), 'Version checkpoint saved.')
  }

  const handleCreateProject = async (data: { name: string; client: string; project_type: string; request_text: string }) => {
    setBusy(true)
    try {
      const newState = await api.createProject(data)
      setProject(newState)
      setReadinessData(null)
      setQueue([])
      await refreshProjects()
      await loadSupplemental(newState.id)
      setNewProjectOpen(false)
      setPage('workspace')
      notify('New project workspace created.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Project creation failed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleSwitchProject = async (id: string) => {
    setBusy(true)
    try { await loadProject(id); setPage('workspace') } catch (err) { notify(err instanceof Error ? err.message : 'Could not open project.', 'error') } finally { setBusy(false) }
  }

  const handleReset = async () => {
    if (!project || !window.confirm('Reset all analysis and derived project data? The original client request will remain.')) return
    await runAction(() => api.resetProject(project.id), 'Project analysis data reset.')
  }

  const handleDelete = async () => {
    if (!project || !window.confirm(`Delete ${project.name} and all of its saved project data? This cannot be undone.`)) return
    setBusy(true)
    try {
      await api.deleteProject(project.id)
      const remaining = await api.listProjects()
      setProjects(remaining)
      if (remaining.length) {
        await loadProject(remaining[0].id)
      } else {
        let sample = await api.createSample()
        sample = await api.analyse(sample.id)
        setProject(sample)
        await refreshProjects()
        await loadSupplemental(sample.id)
      }
      notify('Project deleted.')
      setPage('workspace')
    } catch (err) { notify(err instanceof Error ? err.message : 'Project deletion failed.', 'error') } finally { setBusy(false) }
  }

  if (loading) return <div className="app-loading"><div className="loading-mark">B</div><strong>BriefReady</strong><span>Preparing your workspace</span></div>
  if (error) return <div className="connection-error"><div className="connection-card"><div className="brand-mark large">B</div><div className="eyebrow">WORKSPACE CONNECTION</div><h1>BriefReady could not reach the API.</h1><p>{error}</p><div className="connection-steps"><strong>Start the backend</strong><code>cd backend</code><code>python -m venv .venv</code><code>pip install -r requirements.txt</code><code>uvicorn app.main:app --reload</code></div><Button onClick={() => window.location.reload()} icon={RefreshCw}>Retry connection</Button></div></div>
  if (!project) return null

  const selectedNav = navItems.find((item) => item.id === page)
  const openQuestions = project.questions.filter((q) => q.status !== 'verified' && q.status !== 'not_applicable').length
  const personaHint: Record<Persona, string> = {
    Freelancer: 'Focus on evidence and estimate readiness before committing to the client.',
    Agency: 'Stress test delivery risk and review every scope change before it creates rework.',
    'Project lead': 'Resolve dependencies and unblock the decisions that affect downstream work.',
    Client: 'Review concise questions and confirm the intended deliverables before commitment.',
  }

  return <div className="app-shell">
    <aside className={cn('sidebar', sidebarCollapsed && 'sidebar-collapsed')}>
      <div className="sidebar-brand"><div className="brand-mark">B</div><div className="brand-wordmark"><strong>BriefReady</strong><span>SCOPE INTELLIGENCE</span></div><button className="collapse-control" onClick={() => setSidebarCollapsed((value) => !value)} aria-label="Toggle sidebar"><PanelLeftClose size={16} /></button></div>
      <div className="sidebar-project"><div className="project-avatar">{project.name.slice(0, 1).toUpperCase()}</div><div className="sidebar-project-copy"><span>Current project</span><select aria-label="Current project" value={project.id} onChange={(e) => void handleSwitchProject(e.target.value)}>{projects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div><ChevronDown size={14} /></div>
      <nav className="sidebar-nav">{navItems.map((item) => <div key={item.id}>{item.section && <div className="nav-section-label">{item.section}</div>}<button className={cn('nav-item', page === item.id && 'active')} onClick={() => setPage(item.id)}><item.icon size={17} /><span>{item.label}</span>{item.hint && <small>{item.hint}</small>}{item.id === 'clarification' && openQuestions > 0 && <b>{openQuestions}</b>}</button></div>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-help"><div className="help-icon"><BookOpen size={15} /></div><div><strong>Five stage workflow</strong><span>Analyse, simulate, clarify, validate, finalise</span></div></div><div className="team-identity"><div className="team-avatar">G</div><div><strong>Guest workspace</strong><span>Private browser session</span></div><MoreHorizontal size={16} /></div></div>
    </aside>

    <main className="main-shell">
      <header className="topbar"><div className="breadcrumb"><span>BriefReady</span><ChevronRight size={13} /><strong>{project.name}</strong>{selectedNav && <><ChevronRight size={13} /><span>{selectedNav.label}</span></>}</div><div className="topbar-right"><span className={cn("save-state", busy && "save-state-busy")}>{busy ? <RefreshCw size={12} className="spinner-icon" /> : <span />} {busy ? "Working" : "Saved"}</span><div className="persona-select"><UserRound size={14} /><select value={persona} onChange={(e) => setPersona(e.target.value as Persona)} aria-label="Workflow perspective"><option>Freelancer</option><option>Agency</option><option>Project lead</option><option>Client</option></select></div><span className="no-auth-label">GUEST SESSION</span></div></header>
      <div className="workspace-bar"><div className="workspace-bar-left"><span className="workspace-type">{project.project_type}</span><span className="workspace-dot">•</span><span className="workspace-client">{project.client || 'Client not set'}</span><span className="workspace-dot">•</span><span className="workspace-date">Updated {formatDate(project.updated_at)}</span></div><div className="workspace-bar-right"><span className="revision-label">REV {String(project.revision).padStart(3, '0')}</span><Button variant="secondary" size="sm" icon={Plus} onClick={() => setNewProjectOpen(true)}>New project</Button></div></div>
      <div className="persona-hint"><span className="persona-hint-icon"><UserRound size={13} /></span>{personaHint[persona]}</div>
      {page === 'workspace' && <><div className="workflow-wrapper"><WorkflowRail project={project} /></div><WorkspacePage project={project} readinessData={readinessData} onAnalyse={handleAnalyse} onNavigate={setPage} busy={busy} /></>}
      {page === 'requirements' && <RequirementsPage project={project} onUpdate={handleRequirementUpdate} busy={busy} />}
      {page === 'premortem' && <PremortemPage project={project} onPreview={handlePreview} onReviewScenario={async (scenarioId, status) => { await runAction(() => api.reviewScenario(project.id, scenarioId, status, status === 'false_positive' ? 'Reviewed and excluded from risk ranking.' : 'Returned to active review.'), status === 'false_positive' ? 'Scenario excluded as a false positive.' : 'Scenario returned to active review.') }} />}
      {page === 'agent' && <AgentStudioPage project={project} health={health} onRun={handleAgentRun} busy={busy} />}
      {page === 'clarification' && <ClarificationPage project={project} queue={queue} onRecordResponse={handleRecordResponse} onVerify={handleVerify} onReject={handleReject} onEffort={handleEffort} onPreview={handlePreview} onReopen={async (id) => { await runAction(() => api.reopenQuestion(project.id, id), 'Decision reopened. Related scenarios are active again.') }} onNotApplicable={handleNotApplicable} onRestore={handleRestoreQuestion} busy={busy} />}
      {page === 'assurance' && <AssurancePage project={project} readinessData={readinessData} onSaveBrief={handleSaveBrief} onExport={handleExport} onReviewRevision={handleRevisionReview} onSaveVersion={handleSaveVersion} onNavigate={setPage} busy={busy} />}
      {page === 'settings' && <SettingsPage project={project} health={health} onReset={handleReset} onDelete={handleDelete} busy={busy} />}
      <footer className="app-footer"><span>BriefReady</span><span>Evidence first scope intelligence</span><span>Team NAVKALP · 2026</span></footer>
    </main>
    <Modal open={newProjectOpen} title="Create a project workspace" onClose={() => setNewProjectOpen(false)} wide><NewProjectForm onCreate={handleCreateProject} busy={busy} onCancel={() => setNewProjectOpen(false)} /></Modal>
    {toast && <Toast message={toast.message} kind={toast.kind} onClose={() => setToast(null)} />}
  </div>
}

export default App
