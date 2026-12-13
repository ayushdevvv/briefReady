import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity, AlertCircle, AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight,
  BadgeCheck, BookOpen, Boxes, BriefcaseBusiness, CalendarClock, Check, CheckCheck,
  CheckCircle2, ChevronDown, ChevronRight, CircleHelp, ClipboardCheck, ClipboardCopy,
  Clock3, Command, Copy, Download, ExternalLink, FileCheck2, FileClock, FileQuestion, FileText,
  Filter, GitBranch, GitCommitHorizontal, GitCompareArrows, Info, Layers3, Lightbulb,
  ListChecks, LockKeyhole, Menu, MoreHorizontal, Network, Plus, RefreshCw,
  RotateCcw, Search, Send, Settings2, ShieldAlert, ShieldCheck, SlidersHorizontal,
  Sparkles, Target, Trash2, UserRound, Users, WandSparkles, X, Zap, MessageSquare,
  Mail, LogIn, UserPlus, LogOut, Globe2, ClipboardList, History, Link2, RotateCw, GitMerge,
  type LucideIcon,
} from 'lucide-react'
import { api, getAuthToken, setAuthToken } from './api'
import ScopeSimulationVisual from './ScopeSimulationVisual'
import { EvidenceMarkedText, ImpactGraph, MarkLegend, ProcessTrack, RiskFindingCard, WhatIfProcessCards, WHATIF_TICKS, useTicker } from './LabAnimations'
import Landing from './Landing'
import { CenterToast, LoadingSpinner } from './Feedback'
import type {
  ActivityItem, BriefSection, GateStatus, ProjectListItem, ProjectState, QueueQuestion,
  Requirement, ReadinessData, ResponseRecord, Scenario, VersionRecord,
  ExtractedDecision, SimulationRecord, AdaptiveQuestionSuggestion,
} from './types'


type Page = 'overview' | 'analyse' | 'whatif' | 'premortem' | 'clarification' | 'communication' | 'discovery' | 'stress' | 'review' | 'memory' | 'assurance' | 'settings'

const navItems: { id: Page; label: string; icon: LucideIcon; section?: string }[] = [
  { id: 'overview', label: 'Overview', icon: BriefcaseBusiness },
  { id: 'analyse', label: 'Analyse', icon: FileCheck2 },
  { id: 'whatif', label: 'What-if simulation', icon: GitCompareArrows },
  { id: 'premortem', label: 'Pre-mortem lab', icon: ShieldAlert },
  { id: 'clarification', label: 'Clarifications', icon: MessageSquare },
  { id: 'communication', label: 'Client messages', icon: Mail },
  { id: 'discovery', label: 'Client Discovery', icon: Users, section: 'Scope intelligence' },
  { id: 'stress', label: 'Stress Testing', icon: GitMerge },
  { id: 'memory', label: 'Project Memory', icon: History },
  { id: 'assurance', label: 'Scope & brief', icon: ClipboardCheck, section: 'Delivery' },
  { id: 'review', label: 'Research arena', icon: Sparkles },
  { id: 'settings', label: 'Settings', icon: Settings2, section: 'Account' },
]

const STARTER_REQUEST = 'We need a modern website for our business. Visitors should be able to learn about our services, request an appointment, and make payments online. We need an admin area to manage requests and update website content. The website should work well on mobile devices. We would like to launch as soon as practical.'


function cn(...parts: Array<string | false | undefined | null>) {
  return parts.filter(Boolean).join(' ')
}

function titleFromRequest(value: string) {
  const firstSentence = value.trim().split(/[\n.!?]/, 1)[0] || ''
  const cleaned = firstSentence.replace(/^(?:we\s+(?:need|want|would like)|i\s+(?:need|want)|please|can you|could you|build|create|develop|make)\s+/i, '').trim()
  const compact = cleaned.split(/\s+/).slice(0, 7).join(' ').replace(/[,:;]+$/, '')
  if (!compact) return 'New project'
  const bounded = compact.length > 56 ? `${compact.slice(0, 53).trimEnd()}…` : compact
  return bounded.charAt(0).toUpperCase() + bounded.slice(1)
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

function Button({ children, variant = 'primary', size = 'md', onClick, disabled, icon: Icon, className = '', type = 'button', block = false }: {
  children: React.ReactNode; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'; size?: 'sm' | 'md';
  onClick?: () => void; disabled?: boolean; icon?: LucideIcon; className?: string; type?: 'button' | 'submit'; block?: boolean
}) {
  return <button type={type} disabled={disabled} className={cn('button', `button-${variant}`, `button-${size}`, block && 'block', className)} onClick={onClick}>{Icon && <Icon size={15} strokeWidth={2} />}{children}</button>
}

function IconButton({ icon: Icon, label, onClick, disabled }: { icon: LucideIcon; label: string; onClick?: () => void; disabled?: boolean }) {
  return <button type="button" className="icon-button" aria-label={label} title={label} onClick={onClick} disabled={disabled}><Icon size={16} /></button>
}

function Card({ children, className = '', padding = 'md' }: { children: React.ReactNode; className?: string; padding?: 'sm' | 'md' | 'lg' }) {
  return <section className={cn('card', `card-${padding}`, className)}>{children}</section>
}

function SectionHeading({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: React.ReactNode }) {
  return <div className="section-heading"><div>{eyebrow && <div className="eyebrow">{eyebrow}</div>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action && <div className="section-heading-action">{action}</div>}</div>
}

function EmptyState({ icon: Icon, title, detail, action }: { icon: LucideIcon; title: string; detail: string; action?: React.ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Icon size={22} /></div><h3>{title}</h3><p>{detail}</p>{action}</div>
}

function Modal({ open, title, children, onClose, wide = false }: { open: boolean; title: string; children: React.ReactNode; onClose: () => void; wide?: boolean }) {
  if (!open) return null
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><div className={cn('modal', wide && 'modal-wide')}><div className="modal-header"><h2>{title}</h2><IconButton icon={X} label="Close" onClick={onClose} /></div>{children}</div></div>
}

function GateCard({ title, gate, icon: Icon }: { title: string; gate: GateStatus; icon: LucideIcon }) {
  const progress = gate.total_criteria > 0 ? Math.min(100, (gate.ready_count / gate.total_criteria) * 100) : gate.status === 'ready' ? 100 : 0
  return <div className="gate-card"><div className="gate-top"><div className="gate-icon"><Icon size={17} /></div><StatusPill status={gate.status} /></div><div className="gate-title">{title}</div><div className="gate-progress"><span style={{ width: `${progress}%` }} /></div><div className="gate-meta">{gate.ready_count} of {gate.total_criteria} criteria supported</div>{gate.reasons.length > 0 && <div className="gate-reasons">{gate.reasons.slice(0, 2).map((reason, index) => <div key={index}><span />{reason}</div>)}</div>}</div>
}

function Metric({ label, value, note, icon: Icon, tone = 'default' }: { label: string; value: string | number; note: string; icon: LucideIcon; tone?: string }) {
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

function OverviewPage({ project, readinessData, onNavigate }: {
  project: ProjectState
  readinessData: ReadinessData | null
  onNavigate: (page: Page) => void
}) {
  const confirmed = project.requirements.filter((item) => item.status === 'confirmed').length
  const unclear = project.requirements.filter((item) => item.status === 'unclear').length
  const missing = project.requirements.filter((item) => item.status === 'missing').length
  const openQuestions = project.questions.filter((item) => !['verified', 'not_applicable'].includes(item.status))
  const activeScenarios = project.scenarios.filter((item) => item.status === 'active')
  const maxStatus = Math.max(confirmed, unclear, missing, 1)
  const riskBuckets = [1, 2, 3, 4, 5].map((level) => ({ level, count: activeScenarios.filter((item) => item.severity === level).length }))
  const maxRisk = Math.max(...riskBuckets.map((item) => item.count), 1)
  const topDecisions = [...openQuestions].sort((a, b) => Number(b.blocker) - Number(a.blocker) || b.severity - a.severity).slice(0, 4)
  return <div className="page-content">
    <SectionHeading eyebrow="OVERVIEW" title={project.name || 'Project overview'} description="A live view of what is understood, what still needs a decision, and what could affect delivery." action={<Button icon={FileCheck2} onClick={() => onNavigate('analyse')}>Open analysis</Button>} />
    <div className="premium-feature-grid">{([{id:'discovery',title:'Client Discovery',detail:'Invite clients and review their answers.',icon:Users},{id:'stress',title:'Stress Testing',detail:'Compare outcomes before committing.',icon:GitMerge},{id:'memory',title:'Project Memory',detail:'Review changes to agreed scope.',icon:History}] as {id:Page;title:string;detail:string;icon:LucideIcon}[]).map(item=><button className="premium-feature" key={item.id} onClick={()=>onNavigate(item.id)}><item.icon size={21}/><span><strong>{item.title}</strong><small>{item.detail}</small></span><ChevronRight size={16}/></button>)}</div>
    {!project.analysed ? <Card className="overview-empty" padding="lg"><div className="empty-icon"><FileCheck2 size={22} /></div><h2>Your project is ready to analyse</h2><p>Start with the original client request. Your findings, decisions and delivery checks will appear here.</p><Button onClick={() => onNavigate('analyse')} icon={ArrowRight}>Go to Analyse</Button></Card> : <>
      <div className="metric-grid four overview-metrics">
        <Metric label="Requirements" value={project.requirements.length} note={`${confirmed} confirmed`} icon={ListChecks} tone="teal" />
        <Metric label="Open decisions" value={openQuestions.length} note={`${openQuestions.filter((item) => item.blocker).length} need attention first`} icon={FileQuestion} tone="amber" />
        <Metric label="Active risks" value={activeScenarios.length} note={`${project.scenarios.length} scenarios assessed`} icon={ShieldAlert} tone="violet" />
        <Metric label="Verified answers" value={project.questions.filter((item) => item.status === 'verified').length} note="Reviewed decisions" icon={BadgeCheck} tone="green" />
      </div>
      <div className="overview-visual-grid">
        <Card padding="lg">
          <div className="card-heading"><div><div className="eyebrow">REQUIREMENT BREAKDOWN</div><h2>What the request contains</h2><p>Every item is linked to the original request or a reviewed client response.</p></div><button className="text-button" onClick={() => onNavigate('analyse')}>View all <ArrowRight size={13} /></button></div>
          <div className="overview-bars">
            {[{label:'Confirmed',value:confirmed,cls:'confirmed'},{label:'Unclear',value:unclear,cls:'unclear'},{label:'Missing',value:missing,cls:'missing'}].map((item) => <div className="overview-bar-row" key={item.label}><div className="overview-bar-label"><span>{item.label}</span><strong>{item.value}</strong></div><div className="overview-bar-track"><span className={item.cls} style={{width:`${(item.value / maxStatus) * 100}%`}} /></div></div>)}
          </div>
        </Card>
        <Card padding="lg">
          <div className="card-heading"><div><div className="eyebrow">RISK PROFILE</div><h2>Active scenario severity</h2><p>Unresolved impact across the current project.</p></div><span className="micro-label">1–5 scale</span></div>
          <div className="risk-bars">{riskBuckets.map((item) => <div className="risk-bar-column" key={item.level}><strong>{item.count}</strong><span className="risk-bar-track"><i style={{height:`${Math.max(5,(item.count/maxRisk)*100)}%`}} /></span><small>{item.level}</small></div>)}</div>
          <div className="chart-footnote">Higher severity means a greater effect on delivery, cost, feasibility or commitments.</div>
        </Card>
      </div>
      <div className="overview-bottom-grid">
        <Card padding="lg">
          <div className="card-heading"><div><div className="eyebrow">NEXT DECISIONS</div><h2>What needs an answer</h2></div><button className="text-button" onClick={() => onNavigate('clarification')}>Open queue <ArrowRight size={13} /></button></div>
          {topDecisions.length ? <div className="overview-decision-list">{topDecisions.map((item, index) => <button key={item.id} className="overview-decision-row" onClick={() => onNavigate('clarification')}><span className="overview-decision-index">{String(index+1).padStart(2,'0')}</span><span className="overview-decision-copy"><strong>{item.text}</strong><small>{item.blocker ? 'Needs a decision before progress' : `Severity ${item.severity}/5 · ${item.category}`}</small></span><ChevronRight size={16}/></button>)}</div> : <div className="overview-clear-state"><CheckCircle2 size={18}/><span>All current clarification questions are resolved.</span></div>}
        </Card>
        <Card padding="lg">
          <div className="card-heading"><div><div className="eyebrow">DELIVERY READINESS</div><h2>Before you commit</h2></div><button className="text-button" onClick={() => onNavigate('assurance')}>Review <ArrowRight size={13} /></button></div>
          {readinessData ? <div className="gate-stack"><GateCard title="Estimate readiness" gate={readinessData.gates.estimate} icon={Target}/><GateCard title="Development readiness" gate={readinessData.gates.development} icon={Boxes}/></div> : <div className="inline-loading">Readiness will appear here.</div>}
        </Card>
      </div>
      <Card className="overview-activity-card" padding="lg"><div className="card-heading"><div><div className="eyebrow">RECENT ACTIVITY</div><h2>Project history</h2></div></div><ActivityList items={project.activities}/></Card>
    </>}
  </div>
}

function AnalysePage({ project, onAnalyse, onSaveDraft, onUpdateRequirement, onNavigate, busy, savingDraft }: {
  project: ProjectState
  onAnalyse: (requestText: string) => void
  onSaveDraft: (requestText: string) => Promise<void>
  onUpdateRequirement: (id: string, data: Record<string, unknown>) => Promise<void>
  onNavigate: (page: Page) => void
  busy: boolean
  savingDraft: boolean
}) {
  const [draft, setDraft] = useState(project.request_text || STARTER_REQUEST)
  const resultsRef = useRef<HTMLElement | null>(null)
  const attemptedDraftRef = useRef<string | null>(null)
  useEffect(() => { setDraft(project.request_text || STARTER_REQUEST); attemptedDraftRef.current = null }, [project.id, project.request_text])
  useEffect(() => {
    if (project.analysed || busy || savingDraft || draft.trim().length < 20 || draft === project.request_text || attemptedDraftRef.current === draft) return
    const timer = window.setTimeout(() => { attemptedDraftRef.current = draft; void onSaveDraft(draft) }, 850)
    return () => window.clearTimeout(timer)
  }, [draft, project.id, project.request_text, onSaveDraft, busy, savingDraft])
  useEffect(() => {
    if (project.analysed && resultsRef.current) {
      const timer = window.setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 220)
      return () => window.clearTimeout(timer)
    }
  }, [project.analysed, project.id])
  const counts = {
    confirmed: project.requirements.filter((item) => item.status === 'confirmed').length,
    unclear: project.requirements.filter((item) => item.status === 'unclear').length,
    missing: project.requirements.filter((item) => item.status === 'missing').length,
  }
  const priorityQuestions = [...project.questions].filter((item) => !['verified','not_applicable'].includes(item.status)).sort((a,b) => Number(b.blocker)-Number(a.blocker) || b.severity-a.severity).slice(0,3)
  return <div className="page-content analyse-page">
    <SectionHeading eyebrow="ANALYSE" title="Paste the client request" description="Paste the message as it arrived. Your analysis will stay connected to the exact wording." />
    <Card className="analyse-input-card" padding="lg">
      <div className="card-heading"><div><div className="eyebrow">CLIENT REQUEST</div><h2>What did they ask for?</h2><p>Keep the original language wherever possible. You can edit the starter text or replace it completely.</p></div><span className="source-tag"><LockKeyhole size={12}/> Private workspace</span></div>
      <textarea className="request-input analyse-textarea" value={draft} onChange={(event) => setDraft(event.target.value)} onBlur={(event) => { const next = event.relatedTarget as HTMLElement | null; if (!project.analysed && !next?.closest('.request-footer') && draft.trim().length >= 20 && draft !== project.request_text) { attemptedDraftRef.current = draft; void onSaveDraft(draft) } }} maxLength={30000} disabled={savingDraft || busy} placeholder="Paste the client request here..." aria-label="Original client request" />
      <div className="request-footer"><span>{draft.trim().length.toLocaleString()} characters <span className="draft-save-state">{savingDraft ? '· Saving' : draft === project.request_text ? '· Saved' : '· Unsaved changes'}</span></span><div><Button variant="ghost" onClick={() => setDraft(STARTER_REQUEST)} disabled={savingDraft}>Use starter text</Button><Button icon={WandSparkles} onClick={() => onAnalyse(draft)} disabled={busy || savingDraft || draft.trim().length < 20}>{busy ? 'Analysing request' : project.analysed ? 'Analyse updated request' : 'Analyse request'}</Button></div></div>
      <div className="analyse-note"><Info size={14}/><span>A starter request is prefilled to make it easier to begin. Replace it with the client's actual message or edit it to match. Your original text is saved with this project. After analysis, use Project Memory for client changes to preserve your history.</span></div>
    </Card>
    {!project.analysed && <div className="analyse-before-state"><div className="analyse-before-icon"><Activity size={20}/></div><div><strong>Your findings will appear here</strong><span>Requirements, unclear decisions, missing details, possible risks and the questions worth asking.</span></div></div>}
    {project.analysed && <section id="analysis-results" className="analysis-results" ref={resultsRef}>
      <div className="analysis-results-heading"><div><div className="eyebrow">ANALYSIS RESULTS</div><h2>Here is what your request tells us</h2><p>{project.requirements.length} findings, {project.questions.length} decisions and {project.scenarios.length} possible delivery risks identified.</p></div><Button variant="secondary" icon={BriefcaseBusiness} onClick={() => onNavigate('overview')}>Open overview</Button></div>
      <div className="analysis-status-cards">
        <div className="analysis-status-card status-card-confirmed"><span>Confirmed</span><strong>{counts.confirmed}</strong><small>Clearly stated in the request</small></div>
        <div className="analysis-status-card status-card-unclear"><span>Unclear</span><strong>{counts.unclear}</strong><small>Needs a specific decision</small></div>
        <div className="analysis-status-card status-card-missing"><span>Missing</span><strong>{counts.missing}</strong><small>Not included in the request</small></div>
        <div className="analysis-status-card status-card-risk"><span>Possible risks</span><strong>{project.scenarios.filter((item) => item.status === 'active').length}</strong><small>Potential impact if assumptions differ</small></div>
      </div>
      <div className="analysis-insight-grid">
        <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">PRIORITY DECISIONS</div><h2>Ask these first</h2></div><button className="text-button" onClick={() => onNavigate('clarification')}>All questions <ArrowRight size={13}/></button></div>{priorityQuestions.length ? <div className="analysis-priority-list">{priorityQuestions.map((question,index)=><button className="analysis-priority-row" key={question.id} onClick={()=>onNavigate('clarification')}><span>{String(index+1).padStart(2,'0')}</span><div><strong>{question.text}</strong><small>{question.blocker ? 'Mandatory decision' : `Severity ${question.severity}/5 · Answer effort ${question.effort}/5`}</small></div><ChevronRight size={15}/></button>)}</div> : <p className="muted">No open decisions remain.</p>}</Card>
        <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">RISK PREVIEW</div><h2>What could go wrong</h2></div><button className="text-button" onClick={() => onNavigate('premortem')}>Explore <ArrowRight size={13}/></button></div>{project.scenarios.slice(0,3).map((scenario,index)=><button className="analysis-risk-row" key={scenario.id} onClick={()=>onNavigate('whatif')}><span className={`risk-level risk-level-${scenario.severity}`}>{scenario.severity}</span><span><strong>{scenario.title}</strong><small>{scenario.consequence}</small></span></button>)}{!project.scenarios.length && <p className="muted">No material risk paths were identified.</p>}</Card>
      </div>
      <RequirementsPage project={project} onUpdate={onUpdateRequirement} busy={busy} embedded />
    </section>}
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

function RequirementsPage({ project, onUpdate, busy, embedded = false }: { project: ProjectState; onUpdate: (id: string, data: Record<string, unknown>) => Promise<void>; busy: boolean; embedded?: boolean }) {
  const [filter, setFilter] = useState('all')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(project.requirements[0]?.id || null)
  const [editDescription, setEditDescription] = useState('')
  const [editTitle, setEditTitle] = useState('')
  useEffect(() => { if (!project.requirements.some((r) => r.id === selectedId)) setSelectedId(project.requirements[0]?.id || null) }, [project.requirements, selectedId])
  const selected = project.requirements.find((r) => r.id === selectedId) || null
  useEffect(() => { setEditTitle(selected?.title || ''); setEditDescription(selected?.description || '') }, [selected?.id])
  const visible = project.requirements.filter((r) => (filter === 'all' || (filter === 'conflicts' ? r.tags.includes('conflict') : r.status === filter)) && `${r.title} ${r.description} ${r.category}`.toLowerCase().includes(search.toLowerCase()))
  if (!project.analysed) return embedded ? null : <div className="page-content"><SectionHeading title="Analysis results" description="Inspect each finding against the original request." /><EmptyState icon={FileCheck2} title="No analysis yet" detail="Analyse the request to create source linked findings." /></div>
  return <div className={cn('page-content', embedded && 'page-content-embedded')}>
    {!embedded && <SectionHeading eyebrow="ANALYSIS" title="Requirement details" description="Separate what the client stated from what still needs a decision. Every source finding links to its original wording." />}
    <div className="requirement-layout">
      <Card className="source-card" padding="lg">
        <div className="card-heading"><div><div className="eyebrow">ORIGINAL CLIENT REQUEST</div><h2>Source evidence</h2><p>Choose a highlighted phrase to inspect its linked requirement.</p></div><span className="source-tag"><LockKeyhole size={12} /> Read only</span></div>
        <HighlightedRequest project={project} selectedId={selectedId} onSelect={setSelectedId} />
        <div className="source-legend"><span><i className="legend-confirmed" /> Evidence found</span><span><i className="legend-unclear" /> Ambiguous intent</span><span><i className="legend-missing" /> Not stated</span></div>
      </Card>
      <div className="requirement-register">
        <Card padding="md">
          <div className="register-header"><div><div className="eyebrow">FINDINGS</div><h2>{project.requirements.length} requirements found</h2></div><span className="micro-label">Source-linked results</span></div>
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

const PREMORTEM_STEPS = ['Analyse original requirements', 'Identify ambiguous interpretations', 'Map requirement dependencies', 'Generate hypothetical scenarios', 'Prioritise clarification questions', 'Prepare failure paths']
const LAB_TICKS = PREMORTEM_STEPS.length * 4

function PremortemPage({ project, onReviewScenario }: { project: ProjectState; onReviewScenario: (scenarioId: string, status: 'active' | 'false_positive') => Promise<void> }) {
  const [selectedScenarioId, setSelectedScenarioId] = useState(project.scenarios[0]?.id || null)
  const [runKey, setRunKey] = useState(1)
  const labTick = useTicker(runKey, LAB_TICKS, 230)
  const activeScenario = project.scenarios.find((item) => item.id === selectedScenarioId) || project.scenarios[0]
  useEffect(() => { if (!project.scenarios.some((item) => item.id === selectedScenarioId)) setSelectedScenarioId(project.scenarios[0]?.id || null) }, [project.scenarios, selectedScenarioId])
  if (!project.analysed) return <div className="page-content"><SectionHeading title="Pre-mortem lab" description="Review possible failure paths before committing to the scope." /><EmptyState icon={ShieldAlert} title="Analyse a request first" detail="Potential failure paths will be based on the current project's findings." /></div>
  const activeCount = project.scenarios.filter((item) => item.status === 'active').length
  const resolvedCount = project.scenarios.filter((item) => item.status === 'resolved').length
  const falsePositiveCount = project.scenarios.filter((item) => item.status === 'false_positive').length
  const linkedQuestion = project.questions.find((item) => activeScenario?.question_ids.includes(item.id))
  const labStep = Math.min(PREMORTEM_STEPS.length - 1, Math.floor(labTick / 4))
  const labRunning = labTick < LAB_TICKS
  const markTotal = project.requirements.length + project.scenarios.length
  const marksRevealed = labRunning ? Math.floor((labTick / 9) * markTotal) : markTotal
  const cardsRevealed = labRunning ? Math.max(0, Math.floor((labTick - 11) / 2)) : project.scenarios.length
  return <div className="page-content">
    <SectionHeading eyebrow="PRE-MORTEM" title="Find the failure before it happens" description="Explore how a different reading of the same request could change delivery, cost or expectations." action={<span className="flagship-label"><ShieldCheck size={13}/> Reviewable scenarios</span>} />
    <div className="premortem-banner"><div className="banner-copy"><span className="banner-kicker">DELIVERY RISK REVIEW</span><h2>Look at the ways this project could miss expectations.</h2><p>Each scenario is a hypothesis tied to a requirement or unresolved decision. It never changes the confirmed scope by itself.</p></div><div className="banner-stat"><strong>{activeCount.toString().padStart(2,'0')}</strong><span>Active risks</span><div className="banner-stat-line"/></div><div className="banner-stat"><strong>{resolvedCount.toString().padStart(2,'0')}</strong><span>Resolved</span><div className="banner-stat-line"/></div></div>
    <div className="simulation-results-grid"><div><span>Active scenarios</span><strong>{activeCount}</strong><small>Need clarification or planning</small></div><div><span>Resolved scenarios</span><strong>{resolvedCount}</strong><small>Rechecked after review</small></div><div><span>Excluded scenarios</span><strong>{falsePositiveCount}</strong><small>Reviewed as not relevant</small></div><div><span>Evidence coverage</span><strong>{project.scenarios.filter((item)=>item.evidence_quote).length}/{project.scenarios.length}</strong><small>Linked to source wording</small></div></div>
    <Card className="premortem-lab" padding="lg">
      <div className="card-heading"><div><div className="eyebrow">ANNOTATED ANALYSIS SEQUENCE</div><h2>How BriefReady stress-tests the brief</h2><p className="muted">A transparent sequence from original evidence to reviewable failure paths.</p></div><Button variant="secondary" size="sm" icon={RotateCcw} onClick={() => setRunKey((k) => k + 1)} disabled={labRunning}>{labRunning ? 'Running pre-mortem' : 'Replay pre-mortem'}</Button></div>
      <ProcessTrack steps={PREMORTEM_STEPS} active={labStep} done={!labRunning} />
      <div className="lab-split">
        <div className="lab-pane">
          <div className="lab-pane-head"><div><small>SOURCE EVIDENCE</small><strong>Original client request</strong></div><span className="lab-tag">CLIENT REQUEST</span></div>
          <EvidenceMarkedText text={project.request_text} requirements={project.requirements} scenarios={project.scenarios} revealed={marksRevealed} focusIds={activeScenario ? [activeScenario.id, ...activeScenario.requirement_ids] : []} />
          <MarkLegend />
          <div className="lab-rule"><Info size={14} /><div><strong>Evidence rule</strong><p>A failure path is a hypothesis. It stays outside confirmed scope until client evidence is recorded.</p></div></div>
        </div>
        <div className="lab-pane lab-pane-findings">
          <div className="lab-pane-head"><div><small>{project.scenarios.length} FAILURE PATHS</small><strong>Generated pre-mortem findings</strong></div>{labRunning && <span className="lab-live"><i />Live</span>}</div>
          {project.scenarios.length ? project.scenarios.map((scenario, index) => <RiskFindingCard key={scenario.id} scenario={scenario} index={index} ready={index < cardsRevealed} selected={activeScenario?.id === scenario.id} onSelect={() => setSelectedScenarioId(scenario.id)} />) : <EmptyState icon={ShieldAlert} title="No failure paths identified" detail="The current request did not produce a material counterfactual scenario." />}
        </div>
      </div>
    </Card>
    {activeScenario && <div className="scenario-detail-grid pre-mortem-detail">
      <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">HOW IT COULD HAPPEN</div><h2>{activeScenario.title}</h2></div><span className={`severity-tag severity-${activeScenario.severity}`}>Severity {activeScenario.severity}/5</span></div><div className="failure-chain"><div className="chain-node"><span>01</span><strong>What was said</strong><p>{activeScenario.evidence_quote ? `“${activeScenario.evidence_quote}”` : 'A required detail is absent or open to interpretation.'}</p></div><div className="chain-arrow"><ArrowDownRight size={16}/></div><div className="chain-node"><span>02</span><strong>Possible assumption</strong><p>{activeScenario.failure_chain}</p></div><div className="chain-arrow"><ArrowDownRight size={16}/></div><div className="chain-node consequence"><span>03</span><strong>Potential impact</strong><p>{activeScenario.consequence}</p></div></div><div className="residual-risk"><AlertTriangle size={15}/><div><strong>What remains at risk</strong><p>{activeScenario.residual_risk || 'Review remaining decisions before confirming the delivery plan.'}</p></div></div></Card>
      <Card padding="lg"><div className="eyebrow">TWO POSSIBLE READINGS</div><h2 className="comparison-title">The same words, different outcomes</h2><div className="comparison-columns"><div className="interpretation interpretation-a"><span>OPTION A</span><h3>{activeScenario.alternative_a.split('.')[0] || 'Interpretation A'}</h3><p>{activeScenario.alternative_a}</p></div><div className="interpretation interpretation-b"><span>OPTION B</span><h3>{activeScenario.alternative_b.split('.')[0] || 'Interpretation B'}</h3><p>{activeScenario.alternative_b}</p></div></div><div className="scenario-question"><span className="question-dot"/><div><strong>Decision to clarify</strong><p>{linkedQuestion?.text || 'Review the related decision in the clarification queue.'}</p></div><button className="text-button" onClick={()=>window.dispatchEvent(new CustomEvent('briefready:navigate',{detail:'clarification'}))}>Open question <ArrowRight size={13}/></button></div><div className="scenario-review-actions">{activeScenario.status === 'false_positive' ? <><span className="muted small-text">Excluded from active risk review.</span><Button variant="secondary" size="sm" onClick={()=>onReviewScenario(activeScenario.id,'active')}>Restore scenario</Button></> : <><span className="muted small-text">Keep the audit trail while excluding an irrelevant scenario.</span><Button variant="secondary" size="sm" onClick={()=>onReviewScenario(activeScenario.id,'false_positive')}>Mark not relevant</Button></>}</div></Card>
    </div>}
    <div className="bottom-trust"><ShieldCheck size={15}/> A possible outcome is not a project fact. Only reviewed client decisions can change confirmed scope.</div>
  </div>
}

function MultiBranchPanel({ project, onCompare, busy }: { project: ProjectState; onCompare: (scenarioIds: string[]) => Promise<any>; busy: boolean }) {
  const activeScenarios = project.scenarios.filter((item) => item.status === 'active')
  const [selectedIds, setSelectedIds] = useState<string[]>(activeScenarios.slice(0, 2).map((item) => item.id))
  const [run, setRun] = useState(project.counterfactual_runs?.[0] || null)
  const [running, setRunning] = useState(false)
  useEffect(() => {
    setSelectedIds(project.scenarios.filter((item) => item.status === 'active').slice(0, 2).map((item) => item.id))
    setRun(project.counterfactual_runs?.[0] || null)
  }, [project.id])
  useEffect(() => {
    const activeIds = new Set(activeScenarios.map((item) => item.id))
    setSelectedIds((current) => {
      const valid = current.filter((id) => activeIds.has(id)).slice(0, 3)
      return valid.length ? valid : activeScenarios.slice(0, 2).map((item) => item.id)
    })
  }, [project.scenarios])
  useEffect(() => { if (project.counterfactual_runs?.[0]) setRun(project.counterfactual_runs[0]) }, [project.counterfactual_runs])
  const toggle = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : current.length >= 3 ? current : [...current, id])
  const compare = async () => {
    if (!selectedIds.length) return
    setRunning(true)
    try {
      const result = await onCompare(selectedIds)
      if (result?.run) setRun(result.run)
    } finally { setRunning(false) }
  }
  return <section className="multi-branch-section">
    <div className="scenario-section-heading"><div><span className="eyebrow">COMBINED PROJECT VARIANTS</span><h2>What happens when decisions interact?</h2><p>Choose up to three active risks. BriefReady will compare every A/B combination without changing the approved scope.</p></div><span className="micro-label">Up to 8 variants</span></div>
    {!!activeScenarios.length && <div className="finals-examples"><strong>Explore a combination</strong><p>Start with the highest severity active risks, or select your own. All results are hypothetical.</p><div className="finals-actions">{[1,2,3].filter(n=>n<=activeScenarios.length).map(n=><Button key={n} size="sm" variant="secondary" disabled={busy || running} onClick={()=>setSelectedIds([...activeScenarios].sort((a,b)=>(b.residual_severity??b.severity)-(a.residual_severity??a.severity)).slice(0,n).map(x=>x.id))}>{n} {n===1?'risk':'risks'} · {2**n} outcomes</Button>)}</div></div>}
    <div className="multi-branch-picker">
      {activeScenarios.map((item) => <label className={cn('multi-branch-choice', selectedIds.includes(item.id) && 'selected')} key={item.id}>
        <input type="checkbox" checked={selectedIds.includes(item.id)} onChange={() => toggle(item.id)} disabled={!selectedIds.includes(item.id) && selectedIds.length >= 3}/>
        <span><strong>{item.title}</strong><small>Severity {item.residual_severity ?? item.severity}/5 · {item.question_ids.length} linked decisions</small></span>
      </label>)}
      {!activeScenarios.length && <p className="muted">There are no active scenarios to combine.</p>}
    </div>
    <div className="multi-branch-actions"><span>{selectedIds.length} of 3 scenarios selected · {selectedIds.length ? 2 ** selectedIds.length : 0} possible variants</span><Button icon={GitMerge} onClick={() => void compare()} disabled={busy || running || selectedIds.length === 0}>{running ? 'Comparing variants' : 'Compare combined scenarios'}</Button></div>
    {run && <div className="multi-branch-results">
      <div className="multi-branch-results-head"><div><span className="eyebrow">SAVED COMPARISON</span><h3>{run.variant_count} project variants</h3><p>Compared {run.selected_scenario_ids.length} interacting decisions · {formatDate(run.created_at)}</p></div><StatusPill status="ai_proposed"/></div>
      {!!run.sensitivity?.length && <Card><h3>Decision sensitivity</h3><p className="muted">Largest modelled change when one decision flips and the others stay fixed.</p>{run.sensitivity.map(item => <div className="simulation-history-row" key={item.scenario_id}><strong>{item.title}</strong><span>{item.max_effort_delta}h effort difference · {item.max_risk_delta} risk points</span></div>)}</Card>}
      <div className="multi-variant-grid">{run.variants.map((variant, index) => <article className="multi-variant-card" key={variant.id}>
        <div className="multi-variant-head"><span>VARIANT {String(index + 1).padStart(2, '0')}</span><strong>{variant.risk_exposure} risk points</strong></div>
        <h4>{variant.label}</h4>
        <div className="multi-variant-metrics"><div><small>Indicative effort</small><strong>{variant.effort_low_hours}–{variant.effort_high_hours}h</strong></div><div><small>Open decisions</small><strong>{variant.unresolved_questions}</strong></div><div><small>Interactions</small><strong>{variant.interaction_risk_points}</strong></div></div>
        <div className="multi-variant-choices">{variant.choices.map((choice) => <div key={choice.scenario_id}><span className={choice.path === 'a' ? 'variant-path-a' : 'variant-path-b'}>{choice.path.toUpperCase()}</span><p><strong>{choice.scenario_title}</strong>{choice.interpretation}</p></div>)}</div>
        {variant.affected_deliverables.length > 0 && <div className="multi-variant-deliverables"><small>AFFECTED DELIVERABLES</small><p>{variant.affected_deliverables.join(' · ')}</p></div>}
        {variant.deliverables_added.length > 0 && <div className="multi-variant-delta added"><Plus size={12}/>{variant.deliverables_added.join(', ')}</div>}
        {variant.deliverables_removed.length > 0 && <div className="multi-variant-delta removed"><X size={12}/>{variant.deliverables_removed.join(', ')}</div>}
        {!!variant.dependency_effects?.length && <div className="multi-variant-deliverables"><small>DOWNSTREAM DECISIONS</small><p>{variant.dependency_effects.join(" · ")}</p></div>}
        {variant.interaction_notes.length > 0 && <div className="multi-variant-interactions"><AlertTriangle size={13}/><span>{variant.interaction_notes.join(' ')}</span></div>}
      </article>)}</div>
      <p className="helper-text">Risk points are summed severity indicators, not probabilities. Effort ranges are indicative planning estimates, not quotations. These variants are hypothetical.</p>
    </div>}
  </section>
}

function WhatIfPage({ project, onSimulate, busy }: { project: ProjectState; onSimulate: (scenarioId: string, path: 'a' | 'b', answer: string) => Promise<any>; busy: boolean }) {
  const [selectedScenarioId, setSelectedScenarioId] = useState(project.scenarios[0]?.id || null)
  const [selectedPath, setSelectedPath] = useState<'a' | 'b'>('a')
  const [answer, setAnswer] = useState('')
  const [simulation, setSimulation] = useState<SimulationRecord | null>(null)
  const [assumptions, setAssumptions] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [procKey, setProcKey] = useState(0)
  const procTick = useTicker(procKey, WHATIF_TICKS, 150)
  const selectedScenario = project.scenarios.find((item) => item.id === selectedScenarioId) || project.scenarios[0]
  useEffect(() => { if (!project.scenarios.some((item) => item.id === selectedScenarioId)) setSelectedScenarioId(project.scenarios[0]?.id || null) }, [project.scenarios, selectedScenarioId])
  const runSimulation = async () => {
    if (!selectedScenario) return
    setRunning(true)
    setSimulation(null)
    setProcKey((k) => k + 1)
    try {
      const [result] = await Promise.all([onSimulate(selectedScenario.id, selectedPath, answer.trim()), new Promise((r) => setTimeout(r, WHATIF_TICKS * 150 + 200))])
      if (result?.simulation) {
        setSimulation(result.simulation)
        setAssumptions(result.assumptions || [])
      }
    } finally { setRunning(false) }
  }
  if (!project.analysed) return <div className="page-content"><SectionHeading title="What-if simulation" description="Explore alternative decisions using the current project's findings."/><EmptyState icon={GitCompareArrows} title="Analyse a request first" detail="Simulations will be based on this project's actual requirements and decisions."/></div>
  return <div className="page-content whatif-page">
    <SectionHeading eyebrow="WHAT-IF SIMULATION" title="See how a decision changes the work" description="Compare alternative interpretations, estimate the scope impact and keep the original project untouched." action={<span className="sandbox-tag">Saved previews · no scope change</span>}/>
    {project.scenarios.length > 0 && <div className="whatif-scenario-picks">{project.scenarios.map((scenario, index) => <button key={scenario.id} className={selectedScenario?.id === scenario.id ? 'selected' : ''} onClick={() => { setSelectedScenarioId(scenario.id); setSimulation(null); setSelectedPath('a') }}><span>CASE {String(index + 1).padStart(2, '0')}</span><strong>{scenario.title}</strong><small>Impact {scenario.severity}/5</small></button>)}</div>}
    {selectedScenario ? <Card className="visual-simulation-card whatif-visual-card" padding="lg">
      <div className="visual-simulation-heading"><div><div className="eyebrow">SCOPE COMPARISON</div><h2>{selectedScenario.title}</h2><p>{selectedScenario.failure_chain}</p></div><div className="visual-path-switch"><button className={selectedPath === 'a' ? 'active' : ''} onClick={() => { setSelectedPath('a'); setSimulation(null) }}>Possible path A</button><button className={selectedPath === 'b' ? 'active' : ''} onClick={() => { setSelectedPath('b'); setSimulation(null) }}>Possible path B</button></div></div>
      <div className="whatif-outcome-cards"><div className="whatif-outcome-card outcome-a"><span>{selectedPath === 'a' ? 'SELECTED INTERPRETATION' : 'ALTERNATIVE INTERPRETATION'}</span><h3>{selectedScenario.alternative_a.split('.')[0] || 'Option A'}</h3><p>{selectedScenario.alternative_a}</p></div><div className="whatif-outcome-card outcome-b"><span>{selectedPath === 'b' ? 'SELECTED INTERPRETATION' : 'ALTERNATIVE INTERPRETATION'}</span><h3>{selectedScenario.alternative_b.split('.')[0] || 'Option B'}</h3><p>{selectedScenario.alternative_b}</p></div></div>
      <div className="simulation-run-panel"><div className="form-field"><label htmlFor="simulation-answer">Optional answer or assumption</label><textarea id="simulation-answer" className="text-area" rows={2} value={answer} onChange={(event) => { setAnswer(event.target.value); setSimulation(null) }} placeholder="e.g. Customers should browse products only. No online checkout is needed."/></div><Button icon={Zap} onClick={() => void runSimulation()} disabled={running}>{running ? 'Calculating impact' : 'Calculate scope impact'}</Button></div>
    </Card> : <EmptyState icon={GitCompareArrows} title="No scenarios to compare" detail="There are no alternative scope paths in this analysis."/>}
    {selectedScenario && (running || simulation) && <section className="whatif-process-section"><div className="analysis-results-heading"><div><div className="eyebrow">SIMULATION PIPELINE</div><h2>{running ? 'Processing the selected branch' : 'Branch processed'}</h2><p>Each stage runs against this project's findings. Nothing here changes confirmed scope.</p></div></div><WhatIfProcessCards tick={procTick} path={selectedPath} finished={!running && Boolean(simulation)} /></section>}
    {simulation && <section className="simulation-quantified-results">
      <div className="analysis-results-heading"><div><div className="eyebrow">SIMULATION RESULTS</div><h2>{simulation.label}</h2><p>Projected changes for the selected branch. This is an indicative planning model, not a quote.</p></div><StatusPill status="ai_proposed"/></div>
      <div className="simulation-metric-grid">
        <div className="simulation-metric"><span>Effort range</span><strong>{simulation.metrics.planning_effort_low_hours}–{simulation.metrics.planning_effort_high_hours}h</strong><small>Indicative additional planning effort</small></div>
        <div className="simulation-metric"><span>Deliverables affected</span><strong>{simulation.metrics.affected_deliverables}</strong><small>Current linked deliverables</small></div>
        <div className="simulation-metric"><span>Connected decisions</span><strong>{simulation.metrics.connected_decisions}</strong><small>Upstream and downstream links</small></div>
        <div className="simulation-metric"><span>Risk exposure</span><strong>{simulation.metrics.risk_exposure_before} → {simulation.metrics.risk_exposure_projected}</strong><small>Severity points, not probability</small></div>
      </div>
      <Card padding="lg" className="impact-graph-card"><div className="card-heading"><div><div className="eyebrow">IMPACT GRAPH</div><h2>How this branch moves risk and scope</h2></div><span className="micro-label">Path {simulation.path.toUpperCase()}</span></div><ImpactGraph simulation={simulation} /></Card>
      <div className="simulation-detail-grid">
        <Card padding="lg"><div className="eyebrow">DELIVERABLE CHANGES</div><h2>What could be added or removed</h2><div className="simulation-change-list">{simulation.changes.deliverables_added.map((item) => <div className="simulation-change added" key={`a-${item}`}><Plus size={14}/>{item}</div>)}{simulation.changes.deliverables_removed.map((item) => <div className="simulation-change removed" key={`r-${item}`}><X size={14}/>{item}</div>)}{!simulation.changes.deliverables_added.length && !simulation.changes.deliverables_removed.length && <p className="muted">No direct deliverable change identified for this branch.</p>}</div></Card>
        <Card padding="lg"><div className="eyebrow">DEPENDENCIES & RESIDUAL RISK</div><h2>What remains connected</h2><div className="simulation-change-list">{simulation.changes.dependency_effects.map((item, index) => <div className="simulation-change" key={index}><GitBranch size={14}/>{item}</div>)}{!simulation.changes.dependency_effects.length && <p className="muted">No additional dependency path was identified.</p>}</div><div className="residual-risk"><AlertTriangle size={15}/><div><strong>Residual risk</strong><p>{simulation.changes.residual_risk}</p></div></div></Card>
      </div>
      <Card padding="lg"><div className="eyebrow">HOW TO READ THESE NUMBERS</div><div className="simulation-assumptions">{assumptions.map((item, index) => <p key={index}><Info size={13}/>{item}</p>)}</div></Card>
    </section>}
    {selectedScenario && <Card padding="lg" className="whatif-3d-card"><div className="card-heading"><div><div className="eyebrow">INTERACTIVE 3D MAP</div><h2>Explore both interpretations in space</h2><p className="muted">Drag to rotate, scroll to zoom, click a node to switch path, double-click to reset.</p></div></div><ScopeSimulationVisual scenario={selectedScenario} project={project} selectedPath={selectedPath} previewActive={Boolean(simulation)} onSelectPath={(path) => { if (path !== selectedPath) { setSelectedPath(path); setSimulation(null) } }}/></Card>}

    {project.simulations?.length > 0 && <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">SAVED EXPLORATIONS</div><h2>Recent what-if runs</h2></div><span className="micro-label">{project.simulations.length} saved</span></div><div className="simulation-history-list">{project.simulations.slice(0, 8).map((item) => <div className="simulation-history-row" key={item.id}><div><strong>{item.label}</strong><span>{formatDate(item.created_at)} · Path {item.path.toUpperCase()}</span></div><strong>{item.metrics.planning_effort_low_hours}–{item.metrics.planning_effort_high_hours}h</strong></div>)}</div></Card>}
    <div className="bottom-trust"><ShieldCheck size={15}/> Simulations are saved for reference only. They never update confirmed scope, client decisions or readiness gates.</div>
  </div>
}

function DiscoveryInvitePanel({ project, onCreate, onRevoke, busy }: { project: ProjectState; onCreate: (label: string, hours: number, questionId?: string) => Promise<any>; onRevoke: (sessionId: string) => Promise<void>; busy: boolean }) {
  const [clientLabel, setClientLabel] = useState('Client')
  const [expiry, setExpiry] = useState('72')
  const [targetQuestionId, setTargetQuestionId] = useState('')
  const [newLink, setNewLink] = useState('')
  const [copyState, setCopyState] = useState(false)
  const sessions = project.discovery_sessions || []
  const eligibleQuestions = project.questions.filter((question) => ['open', 'responded'].includes(question.status) && question.applicability !== 'not_applicable' && question.prerequisite_question_ids.every((id) => project.questions.some((item) => item.id === id && item.status === 'verified')))
  const validFocus = targetQuestionId ? eligibleQuestions.some(q => q.id === targetQuestionId) : eligibleQuestions.some(q => q.status === 'open')
  const create = async () => {
    if (!eligibleQuestions.length || !validFocus || busy) return
    const result = await onCreate(clientLabel, Number(expiry), targetQuestionId || undefined)
    if (result?.share_path) setNewLink(`${window.location.origin}${result.share_path}`)
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(newLink); setCopyState(true); window.setTimeout(() => setCopyState(false), 1500) } catch { setCopyState(false) }
  }
  return <Card padding="lg" className="discovery-invite-panel">
    <div className="card-heading"><div><div className="eyebrow">ADAPTIVE CLIENT DISCOVERY</div><h2>Invite a client to clarify the brief</h2><p>Create a private conversation link. The client can answer without creating an account.</p></div><span className="communication-icon"><Users size={18}/></span></div>
    {!project.analysed && <p className="helper-text">Analyse your client request first to create a guided conversation.</p>}
    {project.analysed && !eligibleQuestions.length && <p className="helper-text">No questions are ready to send. Review pending answers or resolve prerequisite decisions in Clarification Centre.</p>}
    <div className="discovery-invite-form"><div className="form-field"><label htmlFor="discovery-client-label">Client or stakeholder label</label><input id="discovery-client-label" className="text-input" value={clientLabel} onChange={(event) => setClientLabel(event.target.value)} placeholder="Client" maxLength={100}/></div><div className="form-field"><label htmlFor="discovery-target-question">Conversation focus</label><select id="discovery-target-question" className="text-input" value={targetQuestionId} onChange={(event) => setTargetQuestionId(event.target.value)}><option value="">Next priority decision</option>{eligibleQuestions.map((question) => <option key={question.id} value={question.id}>{question.category}: {question.text}</option>)}</select><small>Choose a specific decision when collecting input from multiple stakeholders. {!validFocus && eligibleQuestions.length > 0 && "Select an available decision to continue."}</small></div><div className="form-field"><label htmlFor="discovery-expiry">Link expiry</label><select id="discovery-expiry" className="text-input" value={expiry} onChange={(event) => setExpiry(event.target.value)}><option value="24">24 hours</option><option value="72">3 days</option><option value="168">7 days</option><option value="720">30 days</option></select></div><Button icon={Link2} onClick={() => void create()} disabled={busy || !clientLabel.trim() || !project.analysed || !eligibleQuestions.length || !validFocus}>Create discovery link</Button></div>
    {newLink && <div className="discovery-created-link"><div><strong>Share this private link</strong><span>The full link is shown only now. Create a new link if you lose it.</span><code>{newLink}</code><a href={newLink} target="_blank" rel="noopener noreferrer">Open client conversation in a new tab</a></div><Button icon={copyState ? Check : Copy} variant="secondary" onClick={() => void copy()}>{copyState ? 'Copied' : 'Copy link'}</Button></div>}
    <div className="discovery-session-list"><div className="discovery-session-heading"><strong>Recent client sessions</strong><span>{sessions.length} saved</span></div>{sessions.length ? sessions.slice(0,8).map((session) => <div className="discovery-session-row" key={session.id}><div className="discovery-session-avatar">{session.client_label.slice(0,1).toUpperCase()}</div><div className="discovery-session-copy"><strong>{session.client_label}</strong><span>{session.messages?.length || session.turn_count || 0} conversation turns · Expires {formatDate(session.expires_at)}</span>{session.flags?.length ? <small>{session.flags.length} response consistency flag(s) for review</small> : null}</div><StatusPill status={session.revoked_at ? 'dismissed' : session.completed ? 'resolved' : 'open'} compact/>{!session.revoked_at && !session.completed && <Button size="sm" variant="ghost" onClick={() => void onRevoke(session.id)} disabled={busy}>Revoke</Button>}</div>) : <p className="muted">No client discovery sessions yet.</p>}</div>
    <p className="helper-text">Client answers are saved for owner review. They do not become verified decisions automatically. Share links are access credentials, so send them only to the intended stakeholder.</p>
  </Card>
}

function DiscoveryPage({ project, onCreate, onRevoke, onVerify, onReject, onRefresh, busy }: { project: ProjectState; onCreate: (label: string, hours: number, questionId?: string) => Promise<any>; onRevoke: (id: string) => Promise<void>; onVerify: (q: string, r: string, answer: string) => Promise<void>; onReject: (q: string, r: string) => Promise<void>; onRefresh: () => void; busy: boolean }) {
  const sessions = project.discovery_sessions || []
  const pending = project.responses.filter(r => r.source === 'discovery_link' && r.status === 'pending_review')
  return <div className="page-content discovery-owner-page">
    <SectionHeading eyebrow="CLIENT DISCOVERY" title="Understand what your client needs" description="Share a private link, collect answers and approve decisions before they change your brief." action={<Button variant="secondary" icon={RefreshCw} onClick={onRefresh} disabled={busy}>Refresh responses</Button>}/>
    <div className="premium-steps">{['Invite your client','Collect their answers','Review and approve'].map((step,i)=><div key={step}><span>{i+1}</span><strong>{step}</strong></div>)}</div>
    <div className="metric-grid three"><Metric label="Client invitations" value={sessions.length} note="Saved conversations" icon={Users} tone="teal"/><Metric label="Awaiting review" value={pending.length} note="Answers to check" icon={MessageSquare} tone="amber"/><Metric label="Consistency flags" value={sessions.reduce((n,x)=>n+(x.flags?.length||0),0)} note="Potential conflicts" icon={ShieldAlert} tone="violet"/></div>
    <DiscoveryInvitePanel project={project} onCreate={onCreate} onRevoke={onRevoke} busy={busy}/>
    <Card padding="lg"><div className="card-heading"><div><h2>Answers awaiting your review</h2><p>Check the original answer before approving its interpretation.</p></div></div>{pending.length ? pending.map(r=>{const q=project.questions.find(x=>x.id===r.question_id);return <div className="premium-response" key={r.id}><small>{r.stakeholder_label || 'Client'} · {formatDate(r.created_at)}</small><strong>{q?.text || 'Client decision'}</strong><blockquote>{r.text}</blockquote><p>Suggested decision: {r.selected_answer || r.text}</p><div className="communication-pending-actions"><Button size="sm" icon={Check} disabled={busy||!q} onClick={()=>q&&void onVerify(q.id,r.id,r.selected_answer||r.text)}>Approve decision</Button><Button size="sm" variant="secondary" disabled={busy||!q} onClick={()=>q&&void onReject(q.id,r.id)}>Return answer</Button></div></div>}) : <EmptyState icon={MessageSquare} title="No answers waiting for review" detail="Share a client link, then refresh responses when your client has replied."/>}</Card>
    {sessions.length>0&&<Card padding="lg"><h2>Conversation history</h2>{sessions.map(x=><details className="premium-transcript" key={x.id}><summary>{x.client_label} · {formatDate(x.created_at)}</summary>{x.flags?.map((flag,i)=><p className="premium-flag" key={i}>{flag}</p>)}{x.messages?.length?x.messages.map(m=><div className="premium-response" key={m.id}><small>{m.role==='client'?x.client_label:'BriefReady'}</small><p>{m.content}</p></div>):<p className="muted">No conversation messages available yet.</p>}</details>)}</Card>}
  </div>
}

function CommunicationPage({ project, onDraft, onSaveDraft, onExtract, onVerify, onReject, busy }: {
  project: ProjectState
  onDraft: (introduction: string) => Promise<any>
  onSaveDraft: (messageId: string, content: string) => Promise<boolean>
  onExtract: (message: string) => Promise<any>
  onVerify: (questionId: string, responseId: string, answer: string) => Promise<void>
  onReject: (questionId: string, responseId: string) => Promise<void>
  busy: boolean
}) {
  const [introduction, setIntroduction] = useState('')
  const [draft, setDraft] = useState('')
  const [draftId, setDraftId] = useState('')
  const [draftDirty, setDraftDirty] = useState(false)
  const [reply, setReply] = useState('')
  const [matches, setMatches] = useState<ExtractedDecision[]>([])
  const [extractSummary, setExtractSummary] = useState('')
  const [pendingReview, setPendingReview] = useState<string | null>(null)
  const [copyState, setCopyState] = useState(false)
  useEffect(() => {
    if (draftDirty) return
    const savedDraft = [...(project.communications || [])].reverse().find((item) => item.kind === 'outgoing_draft' && item.status === 'draft')
    setDraft(savedDraft?.content || '')
    setDraftId(savedDraft?.id || '')
  }, [project.id, project.communications, draftDirty])
  const makeDraft = async () => { const result = await onDraft(introduction); if (result?.message?.content) { setDraft(result.message.content); setDraftId(result.message.id); setDraftDirty(false) } }
  const saveDraft = async () => { if (!draftId || !draftDirty) return; const saved = await onSaveDraft(draftId, draft); if (saved) setDraftDirty(false) }
  const parseReply = async () => { const result = await onExtract(reply); if (result) { setMatches(result.matches || []); setExtractSummary(result.summary || '') } }
  const copyDraft = async () => { try { await navigator.clipboard.writeText(draft); setCopyState(true); window.setTimeout(() => setCopyState(false), 1500) } catch { setCopyState(false) } }
  const reviewMatch = async (match: ExtractedDecision, approved: boolean) => {
    setPendingReview(match.response_id)
    try {
      if (approved) await onVerify(match.question_id, match.response_id, match.suggested_answer)
      else await onReject(match.question_id, match.response_id)
      setMatches((items) => items.filter((item) => item.response_id !== match.response_id))
    } finally { setPendingReview(null) }
  }
  const pendingCount = project.responses.filter((item) => item.status === 'pending_review' && item.source !== 'discovery_link').length
  return <div className="page-content communication-page">
    <SectionHeading eyebrow="CLIENT COMMUNICATION" title="Turn open decisions into clear conversations" description="Prepare a message for email or chat and review the reply yourself."/>
    <div className="communication-grid">
      <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">OUTGOING MESSAGE</div><h2>Ask the right questions</h2><p>Build a client-ready message from the unresolved decisions in this project.</p></div><span className="communication-icon"><Mail size={18}/></span></div><div className="form-field"><label htmlFor="message-intro">Personal introduction (optional)</label><textarea id="message-intro" className="text-area" rows={2} value={introduction} onChange={(event) => setIntroduction(event.target.value)} placeholder="Hi, thanks for sharing the project details..."/></div><Button icon={WandSparkles} onClick={() => void makeDraft()} disabled={busy || !project.questions.some((q) => !['verified','not_applicable'].includes(q.status))}>Prepare client message</Button>{draft && <div className="communication-draft"><div className="draft-toolbar"><span>EDITABLE MESSAGE</span><div className="draft-toolbar-actions"><Button size="sm" variant="secondary" onClick={() => void saveDraft()} disabled={!draftId || !draftDirty || busy}>Save edits</Button><Button size="sm" variant="secondary" icon={copyState ? Check : Copy} onClick={() => void copyDraft()}>{copyState ? 'Copied' : 'Copy message'}</Button></div></div><textarea className="text-area message-editor" value={draft} onChange={(event) => { setDraft(event.target.value); setDraftDirty(true) }} rows={12}/><p className="helper-text">{draftDirty ? 'Edits are not saved yet.' : 'Saved draft. Edit the message before sending it through your usual email or chat app.'}</p></div>}</Card>
      <Card padding="lg"><div className="card-heading"><div><div className="eyebrow">INCOMING REPLY</div><h2>Understand what the client answered</h2><p>Paste a reply. Possible decisions will be matched to existing questions and kept unverified until you approve them.</p></div><span className="communication-icon"><MessageSquare size={18}/></span></div><textarea className="text-area reply-editor" rows={8} value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Paste the client's email or chat reply here..."/><Button icon={Sparkles} onClick={() => void parseReply()} disabled={busy || reply.trim().length < 5}>Extract possible decisions</Button>{extractSummary && <div className="extraction-summary"><Info size={14}/>{extractSummary}</div>}{matches.length > 0 && <div className="extracted-decision-list">{matches.map((match) => <div className="extracted-decision" key={match.response_id}><div className="extracted-confidence"><strong>{Math.round(match.confidence * 100)}%</strong><span>match confidence</span></div><div className="extracted-copy"><strong>{match.question}</strong><p>{match.suggested_answer}</p><small>{match.reason}</small></div><div className="extracted-actions"><Button size="sm" onClick={() => void reviewMatch(match, true)} disabled={pendingReview === match.response_id || busy}>Verify</Button><Button size="sm" variant="ghost" onClick={() => void reviewMatch(match, false)} disabled={pendingReview === match.response_id || busy}>Return</Button></div></div>)}</div>}</Card>
    </div>
    <div className="communication-history-grid"><Card padding="lg"><div className="card-heading"><div><div className="eyebrow">REVIEW QUEUE</div><h2>Responses awaiting approval</h2></div><StatusPill status={pendingCount ? 'pending_review' : 'verified'}/></div>{pendingCount ? <div className="communication-history-list">{project.responses.filter((item) => item.status === 'pending_review' && item.source !== 'discovery_link').slice(0, 6).map((item) => { const question = project.questions.find((q) => q.id === item.question_id); return <div className="communication-history-row communication-pending-row" key={item.id}><div><strong>{question?.text || 'Client decision'}</strong><span>{item.selected_answer || item.text.slice(0, 120)}</span></div><div className="communication-pending-actions"><Button size="sm" onClick={() => question && void onVerify(question.id, item.id, item.selected_answer || item.text)} disabled={busy || !question}>Verify</Button><Button size="sm" variant="ghost" onClick={() => question && void onReject(question.id, item.id)} disabled={busy || !question}>Return</Button></div></div> })}</div> : <p className="muted">No client responses are waiting for review.</p>}</Card><Card padding="lg"><div className="card-heading"><div><div className="eyebrow">MESSAGE HISTORY</div><h2>Recent communication</h2></div><span className="micro-label">{project.communications?.length || 0} saved</span></div>{project.communications?.length ? <div className="communication-history-list">{project.communications.slice(0, 6).map((item) => <div className="communication-history-row" key={item.id}><div><strong>{item.kind === 'outgoing_draft' ? 'Message to client' : 'Client reply'}</strong><span>{item.content.slice(0, 110).replace(/\s+/g, ' ')}{item.content.length > 110 ? '…' : ''}</span></div><time>{formatDate(item.created_at)}</time></div>)}</div> : <p className="muted">Prepared messages and incoming replies will appear here.</p>}</Card></div>
    <div className="bottom-trust"><ShieldCheck size={15}/> A client message can suggest decisions, but only your review can verify a response and trigger a brief revision.</div>
  </div>
}

function DeeperReviewPage({ project, onRun, onReview, busy }: { project: ProjectState; onRun: (task: string, useResearch: boolean) => Promise<any>; onReview: (runId: string, status: 'reviewed' | 'dismissed', note: string) => Promise<void>; busy: boolean }) {
  const [task, setTask] = useState('Review this project for overlooked scope risks, missing acceptance conditions, integration dependencies and the next decisions that matter most.')
  const [useResearch, setUseResearch] = useState(true)
  const [reviewNote, setReviewNote] = useState<Record<string, string>>({})
  const run = async () => { await onRun(task, useResearch) }
  return <div className="page-content deeper-review-page">
    <SectionHeading eyebrow="RESEARCH ARENA" title="Take a closer look at this project" description="Ask for another perspective on the current brief. Findings remain suggestions until you review them."/>
    <Card padding="lg" className="deeper-review-launch"><div className="card-heading"><div><div className="eyebrow">REVIEW REQUEST</div><h2>What should we investigate?</h2><p>Focus the review on the areas that matter for this project.</p></div><span className="communication-icon"><Sparkles size={18}/></span></div><textarea className="text-area review-task-input" rows={4} value={task} onChange={(event) => setTask(event.target.value)} placeholder="Describe what you want reviewed..."/><label className="research-toggle"><input type="checkbox" checked={useResearch} onChange={(event) => setUseResearch(event.target.checked)}/><span><strong>Include public reference research</strong><small>Use relevant public guidance as context. It will never be treated as client evidence.</small></span><Globe2 size={18}/></label><Button icon={Sparkles} onClick={() => void run()} disabled={busy || task.trim().length < 3}>{busy ? 'Preparing your review' : 'Run deeper review'}</Button></Card>
    <div className="deeper-review-heading"><div><div className="eyebrow">FROM YOUR ANALYSIS</div><h2>What to research next</h2><p>Built from this project's saved findings. No web research or AI run is needed.</p></div></div>
    <div className="arena-board">{([
      ['Highest risks', [...project.scenarios].filter((item) => item.status === 'active').sort((x, y) => y.severity - x.severity).map((item) => [item.title, item.consequence])],
      ['Open decisions', [...project.questions].filter((item) => !['verified', 'not_applicable'].includes(item.status)).sort((x, y) => y.severity - x.severity).map((item) => [item.text, item.context])],
      ['Requirements to check', project.requirements.map((item) => [item.title, item.description])],
    ] as [string, string[][]][]).map(([title, rows]) => <Card padding="lg" key={title}><h3>{title}</h3>{rows.length ? rows.slice(0, 5).map(([name, detail], index) => <button type="button" className="arena-row" key={index} title="Use as the review focus" onClick={() => setTask(`Investigate this for the project: ${name}`)}><strong>{name}</strong><small>{detail}</small></button>) : <p className="muted">{project.analysed ? 'Nothing outstanding.' : 'Analyse the request to fill this list.'}</p>}</Card>)}</div>
    <div className="deeper-review-heading"><div><div className="eyebrow">SAVED REVIEW RESULTS</div><h2>Review history</h2><p>Each run stays attached to this project. Recommendations do not silently alter the brief.</p></div><span className="micro-label">{project.agent_runs?.length || 0} saved reviews</span></div>
    {project.agent_runs?.length ? <div className="deeper-review-list">{project.agent_runs.map((item) => <Card padding="lg" className="deeper-review-result" key={item.id}><div className="card-heading"><div><div className="eyebrow">{formatDate(item.created_at)}</div><h2>{item.task}</h2><p>{item.summary}</p></div><StatusPill status={item.review_status || 'pending'}/></div><div className="review-stage-track">{item.stages.map((stage, index) => {
      const stageKey = String(stage.id || '').toLowerCase()
      const customerStage = stageKey.includes('plan') ? ['Set review focus', 'The review was tailored to your request.']
        : stageKey.includes('research') ? ['Check public context', 'Relevant public references were considered separately from your brief.']
        : stageKey.includes('analyse') || stageKey.includes('analysis') ? ['Explore possible outcomes', 'Potential gaps and alternative interpretations were examined.']
        : stageKey.includes('validate') ? ['Check supporting evidence', 'Findings were checked against the original project information.']
        : stageKey.includes('compile') ? ['Prepare recommendations', 'Suggested next steps are ready for your review.']
        : ['Review step', 'This part of the review has been completed.']
      return <div className="review-stage" key={`${item.id}-${stage.id || index}`}><span>{String(index + 1).padStart(2, '0')}</span><strong>{customerStage[0]}</strong><small>{customerStage[1]}</small></div>
    })}</div><div className="review-result-grid"><div><h3>Potential risks</h3>{item.risks.length ? item.risks.slice(0, 5).map((risk, i) => <div className="review-result-row" key={i}><AlertTriangle size={14}/><span><strong>{risk.title || 'Potential issue'}</strong><small>{risk.consequence || risk.failure_chain || ''}</small></span></div>) : <p className="muted">No additional risks proposed.</p>}</div><div><h3>Suggested next steps</h3>{item.recommended_actions.length ? item.recommended_actions.slice(0, 5).map((action, i) => <div className="review-result-row" key={i}><CheckCircle2 size={14}/><span><strong>{action.title || 'Suggested action'}</strong><small>{action.detail || ''}</small></span></div>) : <p className="muted">No actions proposed.</p>}</div></div>{item.sources.length > 0 && <div className="review-source-list"><h3>Public references</h3>{item.sources.slice(0, 6).map((source, i) => <a key={i} href={source.url} target="_blank" rel="noreferrer"><ExternalLink size={13}/><span>{source.title || source.url}</span></a>)}</div>}{item.review_status === 'pending' && <div className="review-decision-panel"><label className="field-label">Review note (optional)</label><input className="text-input" value={reviewNote[item.id] || ''} onChange={(event) => setReviewNote((value) => ({ ...value, [item.id]: event.target.value }))} placeholder="What should be kept or ignored?"/><div className="review-decision-actions"><Button size="sm" onClick={() => void onReview(item.id, 'reviewed', reviewNote[item.id] || '')} disabled={busy}>Mark reviewed</Button><Button size="sm" variant="secondary" onClick={() => void onReview(item.id, 'dismissed', reviewNote[item.id] || '')} disabled={busy}>Dismiss suggestions</Button></div></div>}{item.review_note && <p className="helper-text">Review note: {item.review_note}</p>}</Card>)}</div> : <EmptyState icon={Sparkles} title="No deeper reviews yet" detail="Run a focused review to get additional risks, recommendations and public references tied to this project."/>}
  </div>
}

function ProjectMemoryPage({ project, onCompare, onReview, busy, onNavigate }: { onNavigate: (page: Page) => void; project: ProjectState; onCompare: (message: string) => Promise<any>; onReview: (proposalId: string, approved: boolean, note: string) => Promise<void>; busy: boolean }) {
  const [message, setMessage] = useState('')
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [comparing, setComparing] = useState(false)
  const compare = async () => {
    if (message.trim().length < 5) return
    setComparing(true)
    try {
      const result = await onCompare(message.trim())
      if (result?.proposal) setMessage('')
    } finally { setComparing(false) }
  }
  const baseline = project.scope_baseline
  const proposals = project.scope_change_proposals || []
  const exampleTarget = baseline?.requirements?.find(item => String(item.title || '').trim())
  const targetTitle = String(exampleTarget?.title || '')
  const examples = targetTitle ? [
    { label: 'Add a requirement', text: 'Add downloadable project activity reports for authorised users.' },
    { label: 'Change a requirement', text: `Change ${targetTitle} to require owner approval before release.` },
    { label: 'Remove a requirement', text: `Remove ${targetTitle}.` },
  ] : []
  const pending = proposals.filter((item) => item.status === 'pending')
  const activeRequirements = project.requirements.filter((item) => item.scope_status === 'active' && item.status === 'confirmed')
  const timeline = [
    ...(project.versions || []).map((item) => ({ id: `v-${item.id}`, title: item.label, detail: item.note, at: item.created_at, kind: 'version' as const })),
    ...(project.activities || []).filter((item) => ['scope_change', 'discovery', 'brief', 'verified_decision'].includes(item.type)).map((item) => ({ id: `a-${item.id}`, title: item.title, detail: item.detail, at: item.created_at, kind: 'activity' as const })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12)
  return <div className="page-content project-memory-page">
    <SectionHeading eyebrow="PROJECT MEMORY" title="Keep the agreed scope connected" description="Compare new client messages with the current scope baseline, review changes and preserve how the project evolves." action={<span className="sandbox-tag">Human-approved changes</span>}/>
    <div className="memory-overview-grid">
      <div className="memory-overview-card"><span>CURRENT SCOPE BASELINE</span><strong>v{baseline?.version || 0}</strong><small>{baseline?.updated_at ? `Updated ${formatDate(baseline.updated_at)}` : 'Captured after analysis'}</small></div>
      <div className="memory-overview-card"><span>CONFIRMED REQUIREMENTS</span><strong>{baseline?.requirements?.length ?? activeRequirements.length}</strong><small>Preserved in the current baseline</small></div>
      <div className="memory-overview-card"><span>PENDING CHANGE REVIEWS</span><strong>{pending.length}</strong><small>Require your approval before applying</small></div>
      <div className="memory-overview-card"><span>RECORDED VERSIONS</span><strong>{project.versions?.length || 0}</strong><small>Saved project snapshots</small></div>
    </div>
    {!baseline?.requirements?.length && <EmptyState icon={GitCompareArrows} title="Establish your scope first" detail="Analyse a request and confirm requirements before checking changes." action={<Button onClick={()=>onNavigate(project.analysed ? 'clarification' : 'analyse')}> {project.analysed ? 'Review decisions' : 'Analyse request'}</Button>}/>}
    <Card padding="lg" className="memory-compare-card">
      <div className="card-heading"><div><div className="eyebrow">CHECK A NEW CLIENT MESSAGE</div><h2>Did the project scope change?</h2><p>Paste a new request, email or message. BriefReady will compare it with the current evidence-backed baseline.</p></div><span className="communication-icon"><GitCompareArrows size={18}/></span></div>
      {!!examples.length && <div className="finals-examples"><strong>Try a change against this project</strong><p>These sample messages use your current scope. Edit one before comparing; nothing is applied automatically.</p><div className="finals-actions">{examples.map(example=><Button key={example.label} variant="secondary" size="sm" disabled={busy || comparing} onClick={()=>setMessage(example.text)}>{example.label}</Button>)}</div></div>}
      <textarea className="text-area memory-message-input" aria-label="New client message" rows={5} value={message} onChange={(event) => setMessage(event.target.value)} placeholder="Paste a new client message or choose an example above."/>
      <div className="memory-compare-actions"><span>Only a proposal is created. No project requirement changes until you approve it.</span><Button icon={GitCompareArrows} onClick={() => void compare()} disabled={busy || comparing || !baseline?.requirements?.length || message.trim().length < 5}>{comparing ? 'Comparing with baseline' : 'Compare with current scope'}</Button></div>
    </Card>
    {!!baseline?.requirements?.length && <Card padding="lg"><div className="card-heading"><div><h2>Current scope snapshot</h2><p>Source-confirmed and client-verified requirements in baseline v{baseline.version}. This is not a signed client agreement.</p></div></div><div className="finals-baseline">{baseline.requirements.map((item,index)=><details key={String(item.id || index)}><summary>{String(item.title || 'Requirement')}</summary><p>{String(item.description || '')}</p>{item.evidence_quote && <blockquote>{String(item.evidence_quote)}</blockquote>}<small>{item.evidence_state === 'client_verified' ? 'Client verified' : 'Source confirmed'}</small></details>)}</div></Card>}
    <section className="memory-proposals-section"><div className="scenario-section-heading"><div><span className="eyebrow">CHANGE REVIEW</span><h2>Scope change proposals</h2><p>Inspect every detected addition, modification or removal before applying it.</p></div><span className="micro-label">{proposals.length} saved</span></div>
      {proposals.length ? <div className="memory-proposal-list">{proposals.map((proposal) => <Card padding="lg" className="memory-proposal-card" key={proposal.id}>
        <div className="memory-proposal-head"><div><span className="eyebrow">BASELINE v{proposal.baseline_version} · {formatDate(proposal.created_at)}</span><h3>{proposal.summary}</h3></div><StatusPill status={proposal.status}/></div>
        <p className="memory-source-message">“{proposal.source_message}”</p>
        <div className="memory-change-list">{proposal.changes.map((change, index) => <div className="memory-change-item" key={`${proposal.id}-${index}`}>
          <div className={`memory-change-kind ${change.kind}`}>{change.kind === 'added' ? <Plus size={14}/> : change.kind === 'removed' ? <X size={14}/> : <RefreshCw size={14}/>} {change.kind}</div>
          <div className="memory-change-copy">{change.previous_text && <div><small>PREVIOUS BASELINE</small><p>{change.previous_text}</p></div>}<div><small>INCOMING CLIENT REQUEST</small><p>{change.incoming_text}</p></div><span>{Math.round(change.confidence * 100)}% heuristic match score · {change.reason}</span></div>
        </div>)}</div>
        {proposal.impact && <div className="memory-change-list"><h4>Projected change impact</h4><p>{proposal.impact.effort_low_hours}–{proposal.impact.effort_high_hours}h indicative review effort · {proposal.impact.risk_points} affected risk points</p>{(["requirements", "decisions", "scenarios", "deliverables"] as const).map(key => <div key={key}><strong>{key}</strong><p>{proposal.impact?.[key]?.join(" · ") || "No linked items"}</p></div>)}</div>}
        {proposal.status === 'pending' && proposal.changes.length > 0 && <div className="memory-review-actions"><input className="text-input" value={reviewNotes[proposal.id] || ''} onChange={(event) => setReviewNotes((current) => ({ ...current, [proposal.id]: event.target.value }))} placeholder="Review note (optional)"/><Button variant="secondary" onClick={() => void onReview(proposal.id, false, reviewNotes[proposal.id] || '')} disabled={busy}>Dismiss</Button><Button icon={CheckCheck} onClick={() => { if (window.confirm("Apply all proposed changes to the current scope and save a new version?")) void onReview(proposal.id, true, reviewNotes[proposal.id] || '') }} disabled={busy}>Approve scope changes</Button></div>}
        {proposal.status === 'pending' && !proposal.changes.length && <div className="finals-examples"><p>No actionable change was detected. Check the wording manually; this is not proof that scope is unchanged.</p><Button variant="secondary" onClick={()=>void onReview(proposal.id,false,'No actionable change detected')} disabled={busy}>Dismiss review</Button></div>}
        {proposal.review_note && <p className="helper-text">Review note: {proposal.review_note}</p>}
      </Card>)}</div> : <EmptyState icon={GitCompareArrows} title="No scope changes detected yet" detail="Paste a new client message above to compare it with the current project baseline."/>}
    </section>
    <Card padding="lg" className="memory-timeline-card"><div className="card-heading"><div><div className="eyebrow">PROJECT HISTORY</div><h2>Decisions and versions</h2><p>Important project events stay connected to the saved history.</p></div><span className="communication-icon"><History size={18}/></span></div>{timeline.length ? <div className="memory-timeline">{timeline.map((item) => <div className="memory-timeline-item" key={item.id}><span className={`memory-timeline-dot ${item.kind}`}/><div><strong>{item.title}</strong><p>{item.detail}</p><small>{formatDate(item.at)}</small></div></div>)}</div> : <p className="muted">Project versions and reviewed changes will appear here.</p>}</Card>
    <div className="bottom-trust"><ShieldCheck size={15}/> A detected change is only a proposal. The current scope baseline remains intact until you approve a revision.</div>
  </div>
}

function AccountModal({ open, onClose, onSubmit, busy }: { open: boolean; onClose: () => void; onSubmit: (mode: 'register' | 'login', email: string, password: string, displayName: string) => Promise<void>; busy: boolean }) {
  const [mode, setMode] = useState<'register' | 'login'>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  useEffect(() => { if (open) { setEmail(''); setPassword(''); setDisplayName('') } }, [open, mode])
  if (!open) return null
  return <Modal open={open} title={mode === 'register' ? 'Save your work across devices' : 'Welcome back'} onClose={onClose}>
    <form className="modal-body account-form" onSubmit={(event) => { event.preventDefault(); void onSubmit(mode, email, password, displayName) }}>
      <p>{mode === 'register' ? 'Create an account to keep your projects when you change browser or device. Your current guest projects will move with you.' : 'Sign in to open your saved projects. Any work in this guest browser will be added to your account.'}</p>
      <div className="account-mode-switch"><button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>Create account</button><button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>Sign in</button></div>
      {mode === 'register' && <><label className="field-label" htmlFor="account-name">Your name</label><input id="account-name" className="text-input" autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Name"/></>}
      <label className="field-label" htmlFor="account-email">Email address</label><input id="account-email" className="text-input" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com"/>
      <label className="field-label" htmlFor="account-password">Password</label><input id="account-password" className="text-input" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} minLength={10} required value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 10 characters"/>
      <div className="account-security-note"><LockKeyhole size={14}/> Your current guest projects will be transferred after account access is confirmed.</div>
      <div className="modal-actions"><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" disabled={busy || !email.trim() || password.length < 10}>{busy ? 'Please wait' : mode === 'register' ? 'Create account' : 'Sign in'}</Button></div>
    </form>
  </Modal>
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
    <div className="question-card-main"><div className="question-rank">{question.rank ? String(question.rank).padStart(2, '0') : <Clock3 size={15} />}</div><div className="question-content"><div className="question-tags"><span className={cn('priority-tag', question.blocker ? 'priority-blocker' : !question.prerequisites_met ? 'priority-dependency' : question.rank === null && question.status !== 'verified' ? 'priority-deferred' : 'priority-scored')}>{question.blocker ? 'Mandatory blocker' : !question.prerequisites_met ? 'Waiting on prerequisite' : question.rank === null && question.status !== 'verified' ? 'Deferred by ranking' : `Priority ${question.priority.toFixed(2)}`}</span><span>{question.category}</span>{question.status === 'responded' && <StatusPill status="responded" compact />}</div><h3>{question.text}</h3><p>{question.context}</p>{question.adaptive_suggestion_id && <div className="adaptive-question-trace"><span>{question.evidence_source === 'client_response' ? 'APPROVED CLIENT EVIDENCE' : 'ORIGINAL REQUEST EVIDENCE'}</span><blockquote>“{question.evidence_quote}”</blockquote><small>{question.adaptive_reason}</small></div>}<div className="question-meta"><span><AlertCircle size={12} /> Severity {question.severity}/5{question.severity_proposed !== question.severity ? ` · proposed ${question.severity_proposed}` : ''}</span><span><Clock3 size={12} /> Answer effort {question.effort}/5{question.effort_proposed !== question.effort ? ` · proposed ${question.effort_proposed}` : ''}</span><span><GitBranch size={12} /> {question.coverage_count} linked risks</span><span>Model confidence {Math.round((question.model_confidence ?? 0.5) * 100)}%</span></div></div><div className="question-actions">{question.status === 'verified' ? <StatusPill status="verified" /> : question.status === 'not_applicable' ? <><StatusPill status="not_applicable" /><Button variant="ghost" size="sm" onClick={() => onRestore(question.id)} disabled={busy}>Restore</Button></> : <><Button variant="secondary" size="sm" onClick={() => setExpanded((value) => !value)}>{question.status === 'responded' ? 'Review response' : expanded ? 'Close' : 'Record response'}</Button>{question.status === 'open' && <Button variant="ghost" size="sm" onClick={() => onNotApplicable(question.id)} disabled={busy}>Not applicable</Button>}</>}<button className="plain-expand" onClick={() => setExpanded((value) => !value)} aria-label="Expand question"><ChevronDown size={16} /></button></div></div>
    {!question.prerequisites_met && <div className="dependency-notice"><LockKeyhole size={13} /> This decision is waiting for a prerequisite answer.</div>}
    {expanded && <div className="question-expanded">
      {question.status === 'responded' && response?.status === 'pending_review' ? <div className="review-panel"><div className="review-heading"><div><div className="eyebrow">CLIENT RESPONSE</div><h4>Review before changing scope</h4></div><StatusPill status="pending_review" /></div><div className="client-response-quote">“{response.text}”</div>{response.stakeholder_label && <p className="helper-text">Submitted by {response.stakeholder_label}{response.source === 'discovery_link' ? ' through a client discovery link' : ''}.</p>}<label className="field-label">Verified interpretation</label><input className="text-input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Write the exact decision to approve" /><label className="field-label">Reviewer note</label><input className="text-input" value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="Optional review note" /><div className="expanded-actions"><Button variant="secondary" onClick={() => onReject(response.id)} disabled={busy}>Return for clarification</Button><Button icon={CheckCheck} onClick={() => onVerify(response.id, answer, true)} disabled={busy || !answer.trim()}>Verify decision</Button></div><p className="helper-text">Verification records the response as client evidence and reruns linked scope checks. The brief revision remains subject to review.</p></div> : question.status === 'verified' ? <div className="verified-summary"><BadgeCheck size={17} /><div><strong>Decision verified</strong><p>{question.selected_answer}</p><Button variant="ghost" size="sm" onClick={() => window.dispatchEvent(new CustomEvent('briefready:reopen', { detail: question.id }))}>Reopen decision</Button></div></div> : question.status === 'not_applicable' ? <div className="verified-summary"><BadgeCheck size={17} /><div><strong>Marked not applicable</strong><p>{question.resolution_note}</p></div></div> : <div className="response-form"><label className="field-label">Client response</label><textarea className="text-area" value={responseText} onChange={(e) => setResponseText(e.target.value)} placeholder="Paste the client's reply or record the decision from a call." /><label className="field-label">Decision to verify</label>{quickOptions[question.category] && <div className="quick-answer-row">{quickOptions[question.category].map((option) => <button className={cn('quick-answer', answer === option && 'selected')} key={option} onClick={() => setAnswer(option)}>{option}</button>)}</div>}<input className="text-input" value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Enter the interpretation that the client confirmed" /><div className="expanded-actions"><span className="helper-text">Saved response requires human review.</span><Button icon={Send} onClick={() => onRecord(responseText, answer)} disabled={busy || !responseText.trim() || !answer.trim()}>Save for review</Button></div></div>}
      <div className="priority-explanation"><Lightbulb size={14} /><span>{question.explanation}</span></div>
      {question.scoring_explanation && <div className="question-score-audit"><strong>{question.human_override ? 'Human scoring override' : 'Scoring audit'}</strong><span>{question.scoring_explanation}</span>{question.human_override && <small>{question.severity_override_reason || question.effort_override_reason}</small>}</div>}
    </div>}
  </div>
}



function DecisionGraph({ project }: { project: ProjectState }) {
  const rows = project.questions.map((question) => {
    const requirement = project.requirements.find((item) => item.id === question.requirement_id)
    const scenarios = project.scenarios.filter((item) => item.question_ids.includes(question.id))
    return { question, requirement, scenarios }
  })
  if (!rows.length) return <EmptyState icon={GitBranch} title="No connected decisions yet" detail="The decision map will appear when your request produces clarification questions." />
  return <div className="decision-map">
    <div className="decision-map-legend"><span><i className="map-dot map-requirement"/> Requirement</span><span><i className="map-dot map-decision"/> Decision</span><span><i className="map-dot map-impact"/> Possible impact</span></div>
    <div className="decision-map-head"><span>REQUESTED WORK</span><span>DECISIONS TO CONFIRM</span><span>CONNECTED RISKS</span></div>
    <div className="decision-map-rows">
      {rows.map(({ question, requirement, scenarios }) => <div className="decision-map-row" key={question.id}>
        <div className="decision-map-node requirement-node">
          <span className="map-node-kicker">REQUIREMENT</span>
          <strong>{requirement?.title || question.category}</strong>
          <small>{requirement?.status ? requirement.status.replaceAll('_', ' ') : 'Related request detail'}</small>
        </div>
        <div className="decision-map-link"><span/></div>
        <div className="decision-map-node question-node">
          <span className="map-node-kicker">CLIENT DECISION</span>
          <strong>{question.text}</strong>
          <small>{question.status === 'verified' ? 'Verified response' : question.blocker ? 'Must be resolved before progress' : `Severity ${question.severity}/5`}</small>
        </div>
        <div className="decision-map-link"><span/></div>
        <div className="decision-map-impact-list">
          {scenarios.length ? scenarios.slice(0, 2).map((scenario) => <div className="decision-map-node impact-node" key={scenario.id}><span className="map-node-kicker">POSSIBLE IMPACT · {scenario.severity}/5</span><strong>{scenario.title}</strong><small>{scenario.consequence}</small></div>) : <div className="decision-map-node impact-node map-no-impact"><strong>No linked risk scenario</strong><small>This decision may still affect deliverables or readiness.</small></div>}
        </div>
      </div>)}
    </div>
    <div className="decision-map-foot"><LockKeyhole size={14}/> Connections reflect the current analysis. A hypothetical answer never changes this map or confirmed scope.</div>
  </div>
}

function AdaptiveSuggestionCard({ suggestion, project, onAccept, onDismiss, busy }: {
  suggestion: AdaptiveQuestionSuggestion; project: ProjectState; onAccept: (id: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>; busy: boolean
}) {
  const requirement = project.requirements.find((item) => item.id === suggestion.requirement_id)
  const sourceQuestion = project.questions.find((item) => item.id === suggestion.source_question_id)
  const linkedScenarios = project.scenarios.filter((item) => suggestion.scenario_ids.includes(item.id))
  return <Card className="adaptive-suggestion-card" padding="lg">
    <div className="adaptive-suggestion-top"><span className="priority-tag priority-scored">Review suggestion</span><span className="micro-label">Depth {suggestion.depth}/2</span></div>
    <h4>{suggestion.text}</h4><p>{suggestion.reason}</p>
    <div className="adaptive-suggestion-evidence"><span>REQUIREMENT · {requirement?.title || 'Linked requirement'}</span><blockquote>“{suggestion.evidence_quote}”</blockquote><small>Follow-up to: {sourceQuestion?.text || 'Reviewed decision'}</small></div>
    <div className="adaptive-suggestion-meta"><span>Severity {suggestion.proposed_severity}/5</span><span>Answer effort {suggestion.proposed_effort}/5</span><span>Confidence {Math.round(suggestion.model_confidence * 100)}%</span><span>{linkedScenarios.length} linked risk(s)</span></div>
    <p className="helper-text">{suggestion.scoring_explanation}</p>
    <div className="adaptive-suggestion-actions"><Button variant="secondary" size="sm" onClick={() => void onDismiss(suggestion.id)} disabled={busy}>Dismiss</Button><Button size="sm" icon={CheckCheck} onClick={() => void onAccept(suggestion.id)} disabled={busy}>Accept into queue</Button></div>
  </Card>
}

function ClarificationPage({ project, queue, onRecordResponse, onVerify, onReject, onEffort, onPreview, onReopen, onNotApplicable, onRestore, onAcceptSuggestion, onDismissSuggestion, busy }: {
  project: ProjectState; queue: QueueQuestion[]; onRecordResponse: (q: string, text: string, answer: string) => Promise<void>;
  onVerify: (q: string, responseId: string, answer: string) => Promise<void>; onReject: (q: string, responseId: string) => Promise<void>;
  onEffort: (q: string, effort: number, severity: number, reason: string) => Promise<void>; onPreview: (q: string, answer: string) => Promise<any>; onReopen: (q: string) => Promise<void>;
  onNotApplicable: (q: string) => Promise<void>; onRestore: (q: string) => Promise<void>;
  onAcceptSuggestion: (id: string) => Promise<void>; onDismissSuggestion: (id: string) => Promise<void>; busy: boolean
}) {
  const [tab, setTab] = useState('queue')
  const [responseApprovals, setResponseApprovals] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState('all')
  const [effortQuestion, setEffortQuestion] = useState<string | null>(null)
  const [effortValue, setEffortValue] = useState(2)
  const [severityValue, setSeverityValue] = useState(3)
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
  const pendingSuggestions = (project.adaptive_suggestions || []).filter((item) => item.status === 'pending')
  const history = project.activities.filter((a) => ['verified', 'response', 'reopened', 'revision', 'applicability', 'adaptive'].includes(a.type))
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
    {tab === 'queue' && <div className="clarification-content"><div className="queue-toolbar"><div><h2>Minimum practical clarification set</h2><p>Applicable decisions ranked against uncovered scenarios.</p></div><div className="segmented-filters">{[['all', 'All'], ['blockers', 'Blockers'], ['review', 'For review'], ['deferred', 'Deferred'], ['verified', 'Verified'], ['not_applicable', 'Not applicable']].map(([id, label]) => <button key={id} className={filter === id ? 'active' : ''} onClick={() => setFilter(id)}>{label}</button>)}</div></div>{pendingSuggestions.length > 0 && <section className="adaptive-suggestions-panel"><div className="adaptive-suggestions-heading"><div><div className="eyebrow">ADAPTIVE FOLLOW-UPS</div><h3>New details surfaced by the reviewed answer</h3><p>These are suggestions, not active questions. Review and accept only the follow-ups that belong in the project scope.</p></div><span className="micro-label">{pendingSuggestions.length} awaiting review</span></div><div className="adaptive-suggestion-list">{pendingSuggestions.map((suggestion) => <AdaptiveSuggestionCard key={suggestion.id} suggestion={suggestion} project={project} onAccept={onAcceptSuggestion} onDismiss={onDismissSuggestion} busy={busy} />)}</div></section>}<div className="queue-layout"><div className="question-stack">{filteredQueue.map((q) => <QuestionResponseEditor key={q.id} question={q} responses={project.responses} onRecord={(text, answer) => onRecordResponse(q.id, text, answer)} onVerify={(responseId, answer) => onVerify(q.id, responseId, answer)} onReject={(responseId) => onReject(q.id, responseId)} onNotApplicable={onNotApplicable} onRestore={onRestore} busy={busy} />)}{filteredQueue.length === 0 && <EmptyState icon={CheckCheck} title="No questions in this view" detail="Change the filter or continue to the next stage." />}</div><aside className="queue-sidebar"><Card><div className="eyebrow">EXPLAINABLE PRIORITY</div><h3>Why this order?</h3><p>Each unresolved scenario contributes its severity once. Covered scenarios add no further value to lower ranked questions.</p><div className="formula-box"><span>Marginal weighted risk coverage</span><strong>Σ severity of new risks</strong><i>÷</i><strong>Answer effort</strong></div><div className="score-guide"><strong>Scoring guide</strong><div><span>1</span> Quick fact, no lookup</div><div><span>2</span> Simple known choice</div><div><span>3</span> Check one document or person</div><div><span>4</span> Multi input research or coordination</div><div><span>5</span> Decision maker alignment or formal review</div></div></Card><Card><div className="eyebrow">EFFORT OVERRIDE</div><h3>Reflect the client effort</h3><p>Proposed effort is an estimate. Adjust it when the client needs research or coordination.</p>{project.questions.filter((q) => q.status === 'open').slice(0, 3).map((q) => <button className="effort-row" key={q.id} onClick={() => { setEffortQuestion(q.id); setEffortValue(q.effort); setSeverityValue(q.severity); setEffortReason(q.effort_override_reason || q.severity_override_reason || '') }}><span>{q.category}</span><strong>{q.effort}/5</strong><ChevronRight size={14} /></button>)}</Card></aside></div></div>}
    {tab === 'graph' && <div className="graph-panel"><div className="panel-intro"><div><h2>Conditional decision graph</h2><p>Trace requirements to client decisions, prerequisites and downstream failure scenarios.</p></div><span className="micro-label">{project.questions.length} decisions mapped</span></div><DecisionGraph project={project} /><div className="graph-note"><Info size={14} /> The graph represents the current project state. Hypothetical previews do not create or change nodes.</div></div>}
    {tab === 'impact' && <div className="impact-layout"><Card padding="lg"><div className="eyebrow">CLARIFICATION IMPACT SIMULATOR</div><h2>Explore an answer before recording it</h2><p className="muted">The preview shows likely scope effects without promoting the answer to verified evidence.</p><div className="form-field"><label>Decision</label><select className="text-input" value={previewQuestion} onChange={(e) => { setPreviewQuestion(e.target.value); setPreviewResult(null) }}>{project.questions.map((q) => <option key={q.id} value={q.id}>{q.category}: {q.text}</option>)}</select></div><div className="form-field"><label>Hypothetical answer</label><textarea className="text-area" value={previewAnswer} onChange={(e) => { setPreviewAnswer(e.target.value); setPreviewResult(null) }} placeholder="Enter a possible client answer" /></div><Button icon={Zap} onClick={runImpact} disabled={previewBusy || !previewAnswer.trim()}>{previewBusy ? 'Simulating' : 'Preview impact'}</Button></Card><Card padding="lg"><div className="eyebrow">SIMULATION OUTPUT</div>{previewResult ? <><div className="simulation-result-heading"><Sparkles size={16} /><strong>Hypothetical effect</strong></div>{previewResult.impact.map((item: string, index: number) => <div className="impact-item" key={index}><span>{index + 1}</span>{item}</div>)}<div className="isolated-note"><LockKeyhole size={14} /> This simulation did not change project state.</div></> : <EmptyState icon={Zap} title="No preview generated" detail="Choose a decision, enter an answer and inspect its likely impact." />}</Card></div>}
    {tab === 'responses' && <div className="response-history"><div className="panel-intro"><div><h2>Client response review</h2><p>Compare stakeholder responses and approve the exact interpretation before changing the brief.</p></div><span className="micro-label">{pendingCount} awaiting review</span></div>{project.responses.length ? project.responses.map((response) => { const question = project.questions.find((q) => q.id === response.question_id); const selected = responseApprovals[response.id] ?? response.selected_answer; return <Card key={response.id} className="response-history-card"><div className="response-history-top"><div><span className="eyebrow">{question?.category || 'Client response'}{response.stakeholder_label ? ` · ${response.stakeholder_label}` : ''}</span><h3>{question?.text}</h3></div><StatusPill status={response.status} /></div><blockquote>“{response.text}”</blockquote><div className="response-history-bottom"><span>Recorded {formatDate(response.created_at)}</span><span>Interpretation: {response.selected_answer || 'Pending'}</span></div>{response.status === 'pending_review' && question && <div className="response-review-inline"><label className="field-label" htmlFor={`response-approval-${response.id}`}>Decision to approve</label><input id={`response-approval-${response.id}`} className="text-input" value={selected} onChange={(event) => setResponseApprovals((current) => ({ ...current, [response.id]: event.target.value }))}/><div className="expanded-actions"><Button variant="secondary" onClick={() => void onReject(question.id, response.id)} disabled={busy}>Return for clarification</Button><Button icon={CheckCheck} onClick={() => void onVerify(question.id, response.id, selected)} disabled={busy || !selected.trim()}>Verify this response</Button></div></div>}</Card> }) : <EmptyState icon={Users} title="No client replies captured" detail="Record a response from the smart question queue to review it here." />}</div>}
    {tab === 'history' && <div className="history-panel"><div className="panel-intro"><div><h2>Resolution history</h2><p>Follow decisions, conflicts, reopened questions and reviewed scope changes over time.</p></div><span className="micro-label">{history.length} events</span></div><ActivityList items={history} />{project.questions.filter((q) => q.status === 'verified').length > 0 && <Card><div className="eyebrow">VERIFIED DECISIONS</div>{project.questions.filter((q) => q.status === 'verified').map((q) => <div className="verified-history-row" key={q.id}><BadgeCheck size={15} /><div><strong>{q.category}</strong><span>{q.selected_answer}</span><small>{formatDate(q.verified_at)}</small></div><Button size="sm" variant="ghost" onClick={() => onReopen(q.id)}>Reopen</Button></div>)}</Card>}</div>}
    <Modal open={!!effortQuestion} title="Adjust question scoring" onClose={() => setEffortQuestion(null)}>
      <div className="modal-body"><p className="muted">Keep the model's proposed scores for audit, while recording your final severity and client answer effort. The queue will recalculate using the final values.</p><label className="field-label">Final severity</label><div className="effort-selector">{[1, 2, 3, 4, 5].map((value) => <button key={value} className={severityValue === value ? 'active' : ''} onClick={() => setSeverityValue(value)}>{value}</button>)}</div><label className="field-label">Final answer effort</label><div className="effort-selector">{[1, 2, 3, 4, 5].map((value) => <button key={value} className={effortValue === value ? 'active' : ''} onClick={() => setEffortValue(value)}>{value}</button>)}</div><label className="field-label">Reason for override</label><textarea className="text-area" value={effortReason} onChange={(e) => setEffortReason(e.target.value)} placeholder="Example: requires approval from the finance lead" /><div className="modal-actions"><Button variant="secondary" onClick={() => setEffortQuestion(null)}>Cancel</Button><Button onClick={async () => { if (effortQuestion && effortReason.trim()) { await onEffort(effortQuestion, effortValue, severityValue, effortReason); setEffortQuestion(null) } }} disabled={!effortReason.trim()}>Save scoring</Button></div></div>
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
  return <div className="validation-layout"><div className="validation-gates">{readinessData ? <><GateCard title="Estimate readiness" gate={readinessData.gates.estimate} icon={Target} /><GateCard title="Development readiness" gate={readinessData.gates.development} icon={Boxes} /></> : <div className="inline-loading">Readiness is unavailable. Refresh project details to try again.</div>}</div><div className="validation-columns"><Card><div className="card-heading"><div><div className="eyebrow">EVIDENCE CLASSIFICATION</div><h2>Assumption firewall</h2><p>Only two evidence states are eligible for confirmed scope.</p></div></div>{counts.map(([label, count, color]) => <div className="firewall-row" key={label as string}><span className={`firewall-dot ${color}`} />{label as string}<strong>{count as number}</strong></div>)}<div className="firewall-rule"><ShieldCheck size={15} /> AI proposed and unresolved claims are excluded from confirmed scope.</div></Card><Card><div className="card-heading"><div><div className="eyebrow">SCOPE CONSISTENCY</div><h2>Validation checks</h2><p>These checks validate scope integrity, not software execution.</p></div><span className="micro-label">{readinessData?.checks.length || 0} checks</span></div><div className="consistency-list">{readinessData?.checks.map((check) => <div className="consistency-row" key={check.id}><span className={cn('consistency-icon', check.severity)}>{check.severity === 'success' ? <Check size={14} /> : <AlertTriangle size={14} />}</span><div><strong>{check.title}</strong><p>{check.detail}</p></div></div>)}</div></Card></div><div className="validation-bottom"><Card><div className="card-heading"><div><div className="eyebrow">OPEN BLOCKERS</div><h2>Decisions still required</h2></div><Button variant="secondary" size="sm" onClick={() => onNavigate('clarification')}>Resolve decisions <ArrowRight size={13} /></Button></div>{project.questions.filter((q) => q.status !== 'verified' && q.status !== 'not_applicable').map((q) => <div className="blocker-row" key={q.id}><span className={q.blocker ? 'blocker-critical' : 'blocker-normal'}>{q.blocker ? <AlertTriangle size={14} /> : <CircleHelp size={14} />}</span><div><strong>{q.category}</strong><p>{q.text}</p></div><StatusPill status={q.status} compact /></div>)}{project.questions.every((q) => q.status === 'verified' || q.status === 'not_applicable') && <p className="muted">All current clarification questions are resolved.</p>}</Card></div></div>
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

function SettingsPage({ project, onReset, onDelete, busy }: { project: ProjectState; onReset: () => Promise<void>; onDelete: () => Promise<void>; busy: boolean }) {
  return <div className="page-content"><SectionHeading eyebrow="SETTINGS" title="Your project" description="Manage the details and saved information for this workspace."/><div className="settings-grid"><Card padding="lg"><div className="eyebrow">PROJECT DETAILS</div><h2>{project.name}</h2><div className="settings-detail-grid"><div><span>Client</span><strong>{project.client||'Not specified'}</strong></div><div><span>Project type</span><strong>{project.project_type}</strong></div><div><span>Created</span><strong>{formatDate(project.created_at)}</strong></div><div><span>Last updated</span><strong>{formatDate(project.updated_at)}</strong></div><div><span>Revision</span><strong>{project.revision}</strong></div><div><span>Access</span><strong>Guest workspace</strong></div></div></Card><Card padding="lg"><div className="eyebrow">YOUR DATA</div><h2>Saved in your workspace</h2><div className="privacy-note"><LockKeyhole size={15}/><div><strong>Your request and analysis are saved</strong><p>This guest workspace is linked to this browser. You can return to it on this device without creating an account. Keep an exported copy of important briefs. Clearing browser storage may remove your access to this guest workspace.</p></div></div><p className="helper-text">You can reset the analysis while keeping the original request, or permanently delete this project and its saved history.</p></Card><Card className="danger-zone" padding="lg"><div className="eyebrow">DATA CONTROLS</div><h2>Reset or delete this project</h2><p>Reset removes findings, decisions and review history while keeping the original request. Delete removes the project and its saved data.</p><div className="danger-actions"><Button variant="secondary" icon={RotateCcw} onClick={onReset} disabled={busy}>Reset analysis</Button><Button variant="danger" icon={Trash2} onClick={onDelete} disabled={busy}>Delete project</Button></div></Card></div></div>
}

function NewProjectForm({ onCreate, busy, onCancel }: { onCreate: (data: { name: string; client: string; project_type: string; request_text: string }) => Promise<void>; busy: boolean; onCancel: () => void }) {
  const [name, setName] = useState('New project')
  const [client, setClient] = useState('')
  const [projectType, setProjectType] = useState('Website')
  const [request, setRequest] = useState(STARTER_REQUEST)
  return <form className="modal-body" onSubmit={(e) => { e.preventDefault(); void onCreate({ name, client, project_type: projectType, request_text: request }) }}><p className="muted">Start with the request you received. You can change every detail before analysing it.</p><label className="field-label">Project name</label><input required className="text-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Website redesign" /><label className="field-label">Client name</label><input className="text-input" value={client} onChange={(e) => setClient(e.target.value)} placeholder="Business or client" /><label className="field-label">Project type</label><select className="text-input" value={projectType} onChange={(e) => setProjectType(e.target.value)}><option>Website</option><option>Web application</option><option>Mobile application</option><option>Software project</option></select><label className="field-label">Original client request</label><textarea required minLength={20} className="text-area large-area" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="Paste the original client message exactly as received." /><div className="modal-actions"><Button variant="secondary" onClick={onCancel}>Cancel</Button><Button type="submit" icon={Plus} disabled={busy || request.trim().length < 20}>{busy ? 'Creating' : 'Create workspace'}</Button></div></form>
}

function App() {
  const [project, setProject] = useState<ProjectState | null>(null)
  const [projects, setProjects] = useState<ProjectListItem[]>([])
  const [readinessData, setReadinessData] = useState<ReadinessData | null>(null)
  const [queue, setQueue] = useState<QueueQuestion[]>([])
  const [view, setView] = useState<'landing' | 'app'>('landing')
  const [page, setPage] = useState<Page>('analyse')
  const [busy, setBusy] = useState(false)
  const [savingDraft, setSavingDraft] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' | 'info' } | null>(null)
  const [newProjectOpen, setNewProjectOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [account, setAccount] = useState<{ id: string; email: string; display_name: string } | null>(null)
  const [accountModalOpen, setAccountModalOpen] = useState(false)

  const notify = useCallback((message: string, kind: 'success' | 'error' | 'info' = 'success') => setToast({ message, kind }), [])

  const loadSupplemental = useCallback(async (id: string) => {
    try {
      const [gateData, queueData] = await Promise.all([api.readiness(id), api.queue(id)])
      setReadinessData(gateData)
      setQueue(queueData)
    } catch (err) {
      setReadinessData(null)
      setQueue([])
      notify(err instanceof Error ? err.message : 'Unable to load project details.', 'error')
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
        if (getAuthToken()) {
          try { setAccount(await api.me()) } catch { setAuthToken(null) }
        }
        const list = await api.listProjects()
        if (!active) return
        setProjects(list)
        if (list.length) {
          const current = await api.getProject(list[0].id)
          if (!active) return
          setProject(current)
          await loadSupplemental(current.id)
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'BriefReady could not connect to your workspace.')
      } finally {
        if (active) setLoading(false)
      }
    }
    void init()
    return () => { active = false }
  }, [loadSupplemental])

  useEffect(() => {
    const handleNavigate = (event: Event) => {
      setPage((event as CustomEvent<Page>).detail)
      setMobileNavOpen(false)
    }
    window.addEventListener('briefready:navigate', handleNavigate)
    return () => window.removeEventListener('briefready:navigate', handleNavigate)
  }, [])

  const runAction = useCallback(async <T,>(action: () => Promise<T>, successMessage?: string): Promise<T | undefined> => {
    setBusy(true)
    try {
      const result = await action()
      if (project?.id) {
        try { await loadProject(project.id); await refreshProjects() } catch { notify('Change saved, but the workspace could not refresh. Reopen the project to see the latest state.', 'info'); return result }
      }
      if (successMessage) notify(successMessage)
      return result
    } catch (err) {
      notify(err instanceof Error ? err.message : 'The action could not be completed.', 'error')
      return undefined
    } finally {
      setBusy(false)
    }
  }, [project?.id, loadProject, refreshProjects, notify])

  const handleSimulate = async (scenarioId: string, path: 'a' | 'b', answer: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    setBusy(true)
    try {
      const result = await api.simulate(project.id, scenarioId, path, answer)
      await loadProject(project.id)
      await refreshProjects()
      notify('Simulation saved. Your confirmed scope is unchanged.')
      return result
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Simulation could not be completed.', 'error')
      return null
    } finally { setBusy(false) }
  }

  const handleCompareCounterfactual = async (scenarioIds: string[]) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.compareCounterfactual(project.id, scenarioIds), 'Combined project variants saved. Confirmed scope is unchanged.')
  }

  const handleCreateDiscovery = async (label: string, hours: number, questionId?: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.createDiscoverySession(project.id, label, hours, questionId), 'Client discovery link created.')
  }

  const handleRevokeDiscovery = async (sessionId: string) => {
    if (!project) return
    await runAction(() => api.revokeDiscoverySession(project.id, sessionId), 'Client discovery link revoked.')
  }

  const handleCompareScopeMessage = async (message: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.compareScopeMessage(project.id, message), 'Potential scope changes identified. Review each proposal.')
  }

  const handleReviewScopeChange = async (proposalId: string, approved: boolean, note: string) => {
    if (!project) return
    await runAction(() => api.reviewScopeChange(project.id, proposalId, approved, note), approved ? 'Scope changes approved. A new version was saved.' : 'Scope change proposal dismissed.')
  }

  const handleDraftClientMessage = async (introduction: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.draftClientMessage(project.id, introduction), 'Client message prepared.')
  }

  const handleSaveClientMessage = async (messageId: string, content: string): Promise<boolean> => {
    if (!project) return false
    const result = await runAction(() => api.updateClientMessage(project.id, messageId, content), 'Client message draft saved.')
    return Boolean(result)
  }

  const handleExtractClientResponse = async (message: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.extractClientResponse(project.id, message), 'Client reply saved for human review.')
  }

  const handleAgentRun = async (task: string, useResearch: boolean) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    return await runAction(() => api.runAgent(project.id, task, useResearch), 'Research saved.')
  }

  const handleAgentReview = async (runId: string, status: 'reviewed' | 'dismissed', note: string) => {
    if (!project) return
    await runAction(() => api.reviewAgentRun(project.id, runId, status, note), status === 'reviewed' ? 'Review marked complete.' : 'Suggestions dismissed.')
  }

  const handleAccountSubmit = async (mode: 'register' | 'login', email: string, password: string, displayName: string) => {
    setBusy(true)
    try {
      const result = mode === 'register' ? await api.register(email, password, displayName) : await api.login(email, password)
      setAuthToken(result.token)
      setAccount(result.account)
      const list = await api.listProjects()
      setProjects(list)
      if (list.length) {
        const current = await api.getProject(list[0].id)
        setProject(current)
        await loadSupplemental(current.id)
        setPage(current.analysed ? 'overview' : 'analyse')
      } else {
        const created = await api.createProject({ name: 'New project', client: '', project_type: 'Website', request_text: STARTER_REQUEST })
        setProject(created)
        await loadSupplemental(created.id)
        await refreshProjects()
        setPage('analyse')
      }
      setView('app')
      setAccountModalOpen(false)
      notify(result.migrated_projects ? `${result.migrated_projects} guest project(s) moved to your account.` : 'Your account is ready.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Account access could not be completed.', 'error')
    } finally { setBusy(false) }
  }

  const handleLogout = () => {
    setAuthToken(null)
    setAccount(null)
    setProject(null)
    setProjects([])
    setReadinessData(null)
    setQueue([])
    setView('landing')
    setPage('analyse')
    notify('You have signed out. Guest mode is still available.')
  }

  const handleLaunch = async () => {
    setView('app')
    setPage('analyse')
    setError('')
    setBusy(true)
    window.scrollTo({ top: 0, behavior: 'auto' })
    try {
      const list = await api.listProjects()
      setProjects(list)
      if (list.length) {
        await loadProject(list[0].id)
      } else {
        const created = await api.createProject({ name: 'New project', client: '', project_type: 'Website', request_text: STARTER_REQUEST })
        setProject(created)
        await refreshProjects()
        await loadSupplemental(created.id)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Could not open your guest workspace.'
      setError(message)
      notify(message, 'error')
    } finally {
      setBusy(false)
      setLoading(false)
    }
  }

  const handleSaveDraft = useCallback(async (requestText: string) => {
    if (!project || busy || savingDraft || requestText === project.request_text) return
    setSavingDraft(true)
    try {
      const updated = await api.updateProject(project.id, { request_text: requestText })
      setProject(updated)
      setReadinessData(null)
      setQueue([])
      await refreshProjects()
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Draft could not be saved.', 'error')
    } finally {
      setSavingDraft(false)
    }
  }, [project?.id, project?.request_text, busy, savingDraft, refreshProjects, notify])

  const handleAnalyse = async (requestText: string) => {
    if (!project || busy || savingDraft) return
    if (project.analysed && requestText !== project.request_text && !window.confirm('Replacing the original request clears existing findings, conversations and version history. To preserve history, use Project Memory instead. Continue?')) return
    if (requestText.trim().length < 20) { notify('Add a little more detail to the client request before analysing.', 'error'); return }
    setBusy(true)
    try {
      await api.updateProject(project.id, { request_text: requestText, confirm_replace: project.analysed && requestText !== project.request_text, name: project.name === 'New project' ? titleFromRequest(requestText) : project.name })
      await api.analyse(project.id)
      await loadProject(project.id)
      await refreshProjects()
      setPage('analyse')
      notify('Your analysis is ready. Review the findings below.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Analysis could not be completed.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const handleRequirementUpdate = async (id: string, data: Record<string, unknown>) => {
    await runAction(() => api.updateRequirement(project!.id, id, data), 'Finding review saved.')
  }
  const handleRecordResponse = async (questionId: string, text: string, answer: string) => {
    await runAction(() => api.recordResponse(project!.id, questionId, text, answer), 'Response saved for review.')
  }
  const handleVerify = async (questionId: string, responseId: string, answer: string) => {
    await runAction(() => api.verifyResponse(project!.id, questionId, responseId, answer, 'Reviewed and approved in the project workspace.'), 'Decision verified. Related scope checks have been updated.')
  }
  const handleReject = async (questionId: string, responseId: string) => {
    await runAction(() => api.verifyResponse(project!.id, questionId, responseId, '', 'Please provide a clearer decision.', false), 'Response returned for clarification.')
  }
  const handleEffort = async (questionId: string, effort: number, severity: number, reason: string) => {
    await runAction(() => api.updateEffort(project!.id, questionId, effort, severity, reason), 'Question scoring updated.')
  }
  const handleAcceptAdaptiveSuggestion = async (suggestionId: string) => {
    await runAction(() => api.acceptAdaptiveSuggestion(project!.id, suggestionId), 'Follow-up accepted into the active clarification queue.')
  }
  const handleDismissAdaptiveSuggestion = async (suggestionId: string) => {
    await runAction(() => api.dismissAdaptiveSuggestion(project!.id, suggestionId), 'Follow-up suggestion dismissed.')
  }
  const handleNotApplicable = async (questionId: string) => {
    if (!project) return
    const reason = window.prompt('Why does this decision not apply to the project?', 'Reviewed as outside this project scope.')
    if (!reason?.trim()) return
    await runAction(() => api.updateApplicability(project.id, questionId, 'not_applicable', reason.trim()), 'Decision marked as not applicable.')
  }
  const handleRestoreQuestion = async (questionId: string) => {
    if (!project) return
    await runAction(() => api.updateApplicability(project.id, questionId, 'applicable', 'Restored for clarification after scope review.'), 'Decision returned to the clarification queue.')
  }
  const handlePreview = async (questionId: string, answer: string) => {
    if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>
    try { return await api.previewAnswer(project.id, questionId, answer) } catch (err) { notify(err instanceof Error ? err.message : 'Preview failed.', 'error'); return null }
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
      notify('Brief downloaded.')
    } catch (err) { notify(err instanceof Error ? err.message : 'Download failed.', 'error') }
  }
  const handleRevisionReview = async (id: string, approved: boolean) => {
    await runAction(() => api.reviewRevision(project!.id, id, approved, approved ? 'Human approved the brief revision.' : 'Revision dismissed after review.'), approved ? 'Brief revision approved.' : 'Revision dismissed.')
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
      setPage('analyse')
      setMobileNavOpen(false)
      notify('Your new project is ready to analyse.')
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Project creation failed.', 'error')
    } finally { setBusy(false) }
  }
  const handleSwitchProject = async (id: string) => {
    setBusy(true)
    try { await loadProject(id); setPage('overview'); setMobileNavOpen(false) } catch (err) { notify(err instanceof Error ? err.message : 'Could not open project.', 'error') } finally { setBusy(false) }
  }
  const handleReset = async () => {
    if (!project || !window.confirm('Reset all findings and review history? The original request will remain.')) return
    await runAction(() => api.resetProject(project.id), 'Analysis reset. Your original request is still saved.')
    setPage('analyse')
  }
  const handleDelete = async () => {
    if (!project || !window.confirm(`Delete ${project.name} and all of its saved information? This cannot be undone.`)) return
    setBusy(true)
    try {
      await api.deleteProject(project.id)
      const remaining = await api.listProjects()
      setProjects(remaining)
      if (remaining.length) {
        await loadProject(remaining[0].id)
        setPage('overview')
      } else {
        setProject(null)
        setReadinessData(null)
        setQueue([])
        setView('landing')
      }
      notify('Project deleted.')
    } catch (err) { notify(err instanceof Error ? err.message : 'Project deletion failed.', 'error') } finally { setBusy(false) }
  }

  if (view === 'landing') return <Landing onLaunch={() => void handleLaunch()} />
  if ((loading || busy) && !project && !error) return <LoadingSpinner fullScreen title="BriefReady" messages={['Opening your workspace', 'Loading saved projects', 'Getting things ready']} />
  if (error && !project) return <div className="connection-error"><div className="connection-card"><div className="brand-mark large">B</div><div className="eyebrow">WORKSPACE CONNECTION</div><h1>We could not open your workspace.</h1><p>{error}</p><Button onClick={() => void handleLaunch()} icon={RefreshCw}>Try again</Button><Button variant="ghost" onClick={() => {setView('landing');setError('')}}>Back to home</Button></div></div>
  if (!project) return <div className="connection-error"><Button onClick={()=>void handleLaunch()} icon={RefreshCw}>Open workspace</Button></div>

  const selectedNav = navItems.find((item) => item.id === page)
  const openQuestions = project.questions.filter((item) => !['verified','not_applicable'].includes(item.status)).length
  return <div className="app-shell">
    {mobileNavOpen && <button type="button" className="sidebar-backdrop" aria-label="Close navigation" onClick={()=>setMobileNavOpen(false)}/>}
    <aside className={cn('sidebar', sidebarCollapsed && 'sidebar-collapsed', mobileNavOpen && 'sidebar-mobile-open')}>
      <div className="sidebar-brand"><div className="brand-mark">B</div><div className="brand-wordmark"><strong>BriefReady</strong><span>PROJECT WORKSPACE</span></div><button className="collapse-control" onClick={()=>mobileNavOpen ? setMobileNavOpen(false) : setSidebarCollapsed((value)=>!value)} aria-label={mobileNavOpen ? 'Close navigation' : 'Collapse navigation'}><Menu size={18}/></button></div>
      <nav className="sidebar-nav">{navItems.map((item)=><div key={item.id}>{item.section&&<div className="nav-section-label">{item.section}</div>}<button className={cn('nav-item',page===item.id&&'active')} aria-current={page===item.id?'page':undefined} onClick={()=>{setPage(item.id);setMobileNavOpen(false)}}><item.icon size={17}/><span>{item.label}</span>{item.id==='clarification'&&openQuestions>0&&<b>{openQuestions}</b>}</button></div>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-help"><div className="help-icon"><ShieldCheck size={15}/></div><div><strong>Your work is saved</strong><span>Return to this browser to continue</span></div></div><div className="team-identity account-identity"><div className="team-avatar">{account ? (account.display_name || account.email).slice(0,1).toUpperCase() : 'G'}</div><div><strong>{account ? (account.display_name || 'Your account') : 'Guest workspace'}</strong><span>{account ? account.email : 'Access is linked to this browser'}</span></div>{account ? <button className="account-mini-action" onClick={handleLogout} title="Sign out" aria-label="Sign out"><LogOut size={15}/></button> : <button className="account-mini-action" onClick={()=>setAccountModalOpen(true)} title="Save across devices" aria-label="Save across devices"><UserPlus size={15}/></button>}</div></div>
    </aside>
    <main className="main-shell" aria-busy={busy}>
      <header className="topbar"><div className="topbar-left"><button className="mobile-nav-toggle" type="button" onClick={()=>window.matchMedia('(max-width: 820px)').matches ? setMobileNavOpen((open)=>!open) : setSidebarCollapsed((value)=>!value)} aria-label="Open or close navigation" aria-expanded={mobileNavOpen || !sidebarCollapsed}><Menu size={20}/></button><div className="breadcrumb"><span>BriefReady</span><ChevronRight size={13}/><strong>{project.name}</strong>{selectedNav&&<><ChevronRight size={13}/><span>{selectedNav.label}</span></>}</div></div><div className="topbar-right"><span className={cn('save-state',busy&&'save-state-busy')}>{busy?<RefreshCw size={12} className="spinner-icon"/>:<span/>}{busy?'Working':savingDraft?'Saving':'Workspace'}</span><button className="account-top-action" onClick={()=>account ? handleLogout() : setAccountModalOpen(true)}>{account ? <><UserRound size={13}/>{account.display_name || account.email}<LogOut size={12}/></> : <><UserPlus size={13}/>Save across devices</>}</button></div></header>
      <div className="workspace-bar"><div className="workspace-bar-left"><span className="workspace-type">{project.project_type}</span><span className="workspace-dot">•</span><span className="workspace-client">{project.client||'No client added'}</span><span className="workspace-dot">•</span><span className="workspace-date">Updated {formatDate(project.updated_at)}</span></div><div className="workspace-bar-right"><Button variant="ghost" size="sm" icon={RefreshCw} disabled={busy || savingDraft} onClick={()=>void runAction(()=>api.getProject(project.id))}>Refresh</Button><span className="revision-label">REV {String(project.revision).padStart(3,'0')}</span><Button variant="secondary" size="sm" icon={Plus} onClick={()=>setNewProjectOpen(true)}>New project</Button></div></div>
      {project.analysed && page !== 'settings' && <div className="finals-journey" aria-label="Project workflow">{([['analyse','Understand request'],['discovery','Ask client'],['stress','Compare risks'],['assurance','Prepare brief'],['memory','Track changes']] as [Page,string][]).map(([id,label],index)=><button key={id} type="button" aria-current={page===id?'step':undefined} className={page===id?'active':''} onClick={()=>setPage(id)}><span>{index+1}</span>{label}</button>)}</div>}
      {!project.analysed && ['whatif','premortem','communication','review','clarification','assurance'].includes(page) && <div className="page-content"><EmptyState icon={FileCheck2} title="Start with a client request" detail="Analyse the original request first to unlock this workspace." action={<Button onClick={()=>setPage('analyse')}>Analyse request</Button>}/></div>}
      {page==='overview'&&<OverviewPage project={project} readinessData={readinessData} onNavigate={setPage}/>}
      {page==='analyse'&&<AnalysePage project={project} onAnalyse={handleAnalyse} onSaveDraft={handleSaveDraft} onUpdateRequirement={handleRequirementUpdate} onNavigate={setPage} busy={busy} savingDraft={savingDraft}/>}
      {page==='whatif'&&project.analysed&&<WhatIfPage project={project} onSimulate={handleSimulate} busy={busy}/>}
      {page==='premortem'&&project.analysed&&<PremortemPage project={project} onReviewScenario={async(scenarioId,status)=>{await runAction(()=>api.reviewScenario(project.id,scenarioId,status,status==='false_positive'?'Reviewed and excluded from risk ranking.':'Returned to active review.'),status==='false_positive'?'Scenario marked as not relevant.':'Scenario restored to review.')}}/>}
      {page==='communication'&&project.analysed&&<CommunicationPage project={project} onDraft={handleDraftClientMessage} onSaveDraft={handleSaveClientMessage} onExtract={handleExtractClientResponse} onVerify={handleVerify} onReject={handleReject} busy={busy}/>}
      {page==='discovery'&&!project.analysed&&<div className="page-content"><EmptyState icon={Users} title="Start with a client request" detail="Analyse a request to identify questions for your client." action={<Button onClick={()=>setPage('analyse')}>Analyse request</Button>}/></div>}
      {page==='discovery'&&project.analysed&&<DiscoveryPage key={project.id} project={project} onCreate={handleCreateDiscovery} onRevoke={handleRevokeDiscovery} onVerify={handleVerify} onReject={handleReject} onRefresh={()=>void runAction(()=>api.getProject(project.id),'Responses refreshed.')} busy={busy}/>}
      {page==='stress'&&<div className="page-content"><SectionHeading eyebrow="STRESS TESTING" title="Compare possible project outcomes" description="Explore how unresolved decisions interact before committing to an estimate."/>{project.analysed?<MultiBranchPanel key={project.id} project={project} onCompare={handleCompareCounterfactual} busy={busy}/>:<EmptyState icon={GitMerge} title="Start with your client request" detail="Analyse the request to identify risks you can compare." action={<Button onClick={()=>setPage('analyse')}>Analyse request</Button>}/>}</div>}
      {page==='review'&&project.analysed&&<DeeperReviewPage project={project} onRun={handleAgentRun} onReview={handleAgentReview} busy={busy}/>}
      {page==='memory'&&<ProjectMemoryPage project={project} onNavigate={setPage} onCompare={handleCompareScopeMessage} onReview={handleReviewScopeChange} busy={busy}/>}
      {page==='clarification'&&project.analysed&&<ClarificationPage project={project} queue={queue} onRecordResponse={handleRecordResponse} onVerify={handleVerify} onReject={handleReject} onEffort={handleEffort} onPreview={handlePreview} onReopen={async(id)=>{await runAction(()=>api.reopenQuestion(project.id,id),'Decision reopened. Related risks are active again.')}} onNotApplicable={handleNotApplicable} onRestore={handleRestoreQuestion} onAcceptSuggestion={handleAcceptAdaptiveSuggestion} onDismissSuggestion={handleDismissAdaptiveSuggestion} busy={busy}/>}
      {page==='assurance'&&project.analysed&&<AssurancePage project={project} readinessData={readinessData} onSaveBrief={handleSaveBrief} onExport={handleExport} onReviewRevision={handleRevisionReview} onSaveVersion={handleSaveVersion} onNavigate={setPage} busy={busy}/>}
      {page==='settings'&&<SettingsPage project={project} onReset={handleReset} onDelete={handleDelete} busy={busy}/>}
      <footer className="app-footer"><span>BriefReady</span><span>Your project scope, clearly understood</span><span>{account ? 'Private account workspace' : 'Private guest workspace'}</span></footer>
    </main>
    <Modal open={newProjectOpen} title="Create a new project" onClose={()=>setNewProjectOpen(false)} wide><NewProjectForm onCreate={handleCreateProject} busy={busy} onCancel={()=>setNewProjectOpen(false)}/></Modal>
    <AccountModal open={accountModalOpen} onClose={()=>setAccountModalOpen(false)} onSubmit={handleAccountSubmit} busy={busy}/>
    {busy&&<LoadingSpinner fullScreen title="BriefReady" messages={['Working on your request','Please keep this window open','Still working — this may take a moment']}/>}
    {toast&&<CenterToast message={toast.message} kind={toast.kind} onClose={()=>setToast(null)}/>}
  </div>
}


export default App
