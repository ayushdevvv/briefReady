import { useEffect, useMemo, useState } from 'react'
import { Check, Link2, Loader2 } from 'lucide-react'
import type { Requirement, Scenario, SimulationRecord } from './types'

/** Ticks 0..max at a fixed interval whenever runKey changes. */
export function useTicker(runKey: number, max: number, ms: number) {
  const [tick, setTick] = useState(max)
  useEffect(() => {
    if (!runKey) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setTick(max); return }
    setTick(0)
    const id = window.setInterval(() => setTick((t) => { if (t >= max) { window.clearInterval(id); return t } return t + 1 }), ms)
    return () => window.clearInterval(id)
  }, [runKey, max, ms])
  return tick
}

type Tone = 'confirmed' | 'unclear' | 'missing'
type Mark = { start: number; end: number; tone: Tone; ids: string[] }

/** Source request with highlighter-style marks that sweep in one by one. */
export function EvidenceMarkedText({ text, requirements, scenarios, revealed, focusIds = [] }: {
  text: string; requirements: Requirement[]; scenarios: Scenario[]; revealed: number; focusIds?: string[]
}) {
  const { segments, total } = useMemo(() => {
    const marks: Mark[] = []
    requirements.forEach((r) => {
      if (r.evidence_source === 'request' && r.evidence_start != null && r.evidence_end != null && r.evidence_end > r.evidence_start)
        marks.push({ start: r.evidence_start, end: r.evidence_end, tone: r.status, ids: [r.id] })
    })
    const lower = text.toLowerCase()
    scenarios.forEach((s) => {
      const q = s.evidence_quote?.trim().replace(/^["“]|["”]$/g, '')
      if (!q) return
      const at = lower.indexOf(q.toLowerCase())
      if (at < 0) return
      const hit = marks.find((m) => at < m.end && at + q.length > m.start)
      if (hit) { hit.ids.push(s.id); return }
      marks.push({ start: at, end: at + q.length, tone: 'missing', ids: [s.id] })
    })
    marks.sort((a, b) => a.start - b.start || b.end - a.end)
    const out: { text: string; mark?: Mark; order?: number }[] = []
    let cursor = 0, order = 0
    for (const m of marks) {
      if (m.start < cursor) continue
      if (m.start > cursor) out.push({ text: text.slice(cursor, m.start) })
      out.push({ text: text.slice(m.start, m.end), mark: m, order: order++ })
      cursor = m.end
    }
    if (cursor < text.length) out.push({ text: text.slice(cursor) })
    return { segments: out, total: order }
  }, [text, requirements, scenarios])

  return <div className="lab-source-text" data-total={total}>
    “{segments.map((seg, i) => seg.mark
      ? <mark key={i} className={['lab-mark', `lab-mark-${seg.mark.tone}`, (seg.order ?? 0) < revealed && 'on', seg.mark.ids.some((id) => focusIds.includes(id)) && 'focus'].filter(Boolean).join(' ')} style={{ transitionDelay: `${((seg.order ?? 0) % 3) * 60}ms` }}>{seg.text}</mark>
      : <span key={i}>{seg.text}</span>)}”
  </div>
}

export function MarkLegend() {
  return <div className="lab-legend"><span><i className="lg-confirmed" />Confirmed evidence</span><span><i className="lg-unclear" />Ambiguous evidence</span><span><i className="lg-missing" />Missing specificity / risk</span></div>
}

/** Horizontal stepper showing pending / running / done for each stage. */
export function ProcessTrack({ steps, active, done }: { steps: string[]; active: number; done: boolean }) {
  return <div className="lab-track" style={{ ['--progress' as string]: `${done ? 100 : Math.min(100, (active / Math.max(steps.length - 1, 1)) * 100)}%` }}>
    <div className="lab-track-line"><span /></div>
    {steps.map((label, i) => {
      const state = done || i < active ? 'done' : i === active ? 'running' : 'pending'
      return <div key={label} className={`lab-step ${state}`}>
        <span className="lab-step-dot">{state === 'done' ? <Check size={13} /> : state === 'running' ? <Loader2 size={13} className="spin" /> : null}</span>
        <small>STEP {i + 1}</small><strong>{label}</strong><em>{state === 'done' ? 'Complete' : state === 'running' ? 'Processing' : 'Queued'}</em>
      </div>
    })}
  </div>
}

/** Pre-mortem finding card that shows a skeleton until it is "generated". */
export function RiskFindingCard({ scenario, index, ready, selected, onSelect }: { scenario: Scenario; index: number; ready: boolean; selected: boolean; onSelect: () => void }) {
  if (!ready) return <div className="lab-finding skeleton"><span /><span /><span /><span /></div>
  const tone = scenario.status === 'false_positive' ? 'excluded' : scenario.severity >= 4 ? 'high' : scenario.severity >= 3 ? 'medium' : 'low'
  return <button className={`lab-finding in ${selected ? 'selected' : ''}`} onClick={onSelect}>
    <div className="lab-finding-top"><small>RISK-{String(index + 1).padStart(3, '0')}</small><span className={`lab-pill lab-pill-${tone}`}>{tone === 'excluded' ? 'Excluded' : `Severity ${scenario.severity}/5`}</span></div>
    <h4>{scenario.title}</h4><p>{scenario.consequence}</p>
    {scenario.evidence_quote && <div className="lab-quote"><Link2 size={12} />“{scenario.evidence_quote}”</div>}
    <div className="lab-finding-foot"><span>{scenario.question_ids.length ? 'Linked clarification' : 'Evidence review'}</span><span className="lab-link">Inspect failure path ›</span></div>
  </button>
}

const WHATIF_STAGES = ['Reading scenario evidence', 'Branching interpretation', 'Estimating effort & deliverables', 'Scoring residual risk']
export const WHATIF_TICKS = WHATIF_STAGES.length * 5

export function WhatIfProcessCards({ tick, path, finished }: { tick: number; path: 'a' | 'b'; finished: boolean }) {
  return <div className="whatif-process-grid">
    {WHATIF_STAGES.map((label, i) => {
      const local = tick - i * 5
      const state = finished || local >= 5 ? 'done' : local >= 0 ? 'running' : 'pending'
      const pct = state === 'done' ? 100 : state === 'running' ? Math.round(((local + 1) / 5) * 100) : 0
      return <div key={label} className={`whatif-process-card ${state}`}>
        <div className="wpc-top"><small>STAGE {String(i + 1).padStart(2, '0')}</small><span className="wpc-icon">{state === 'done' ? <Check size={13} /> : state === 'running' ? <Loader2 size={13} className="spin" /> : null}</span></div>
        <strong>{i === 1 ? `${label} ${path.toUpperCase()}` : label}</strong>
        <div className="wpc-bar"><span style={{ width: `${pct}%` }} /></div>
        <em>{state === 'done' ? 'Done' : state === 'running' ? `${pct}%` : 'Waiting'}</em>
      </div>
    })}
  </div>
}

/** Animated impact graph: risk trajectory line + metric bars + effort range. */
export function ImpactGraph({ simulation }: { simulation: SimulationRecord }) {
  const [shown, setShown] = useState(false)
  useEffect(() => { setShown(false); const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true))); return () => cancelAnimationFrame(id) }, [simulation.id])
  const m = simulation.metrics
  const risk = [m.risk_exposure_before, m.risk_exposure_projected, m.residual_risk_points]
  const riskMax = Math.max(...risk, 1)
  const W = 420, H = 190, pad = 34
  const pts = risk.map((v, i) => [pad + i * ((W - pad * 2) / 2), H - pad - (v / riskMax) * (H - pad * 2)])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ')
  const bars = [
    ['Affected requirements', m.affected_requirements], ['Affected deliverables', m.affected_deliverables],
    ['Connected decisions', m.connected_decisions], ['Decisions unlocked', m.downstream_decisions_unlocked], ['Upstream prerequisites', m.upstream_prerequisites],
  ] as const
  const barMax = Math.max(...bars.map((b) => b[1]), 1)
  const effortMax = Math.max(m.planning_effort_high_hours * 1.25, 1)
  return <div className={`impact-graph ${shown ? 'shown' : ''}`}>
    <div className="impact-graph-panel">
      <span className="eyebrow">RISK TRAJECTORY</span>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Risk exposure before, projected and residual">
        {[0, 0.5, 1].map((f) => <line key={f} x1={pad} x2={W - pad} y1={pad + f * (H - pad * 2)} y2={pad + f * (H - pad * 2)} className="ig-grid" />)}
        <path d={`${line} L${pts[2][0]},${H - pad} L${pts[0][0]},${H - pad} Z`} className="ig-area" />
        <path d={line} className="ig-line" pathLength={1} />
        {pts.map((p, i) => <g key={i} className="ig-point" style={{ transitionDelay: `${300 + i * 200}ms` }}><circle cx={p[0]} cy={p[1]} r={5} /><text x={p[0]} y={p[1] - 11} textAnchor="middle">{risk[i]}</text><text x={p[0]} y={H - 12} textAnchor="middle" className="ig-axis">{['Now', 'Projected', 'Residual'][i]}</text></g>)}
      </svg>
    </div>
    <div className="impact-graph-panel">
      <span className="eyebrow">SCOPE FOOTPRINT</span>
      <div className="ig-bars">{bars.map(([label, v], i) => <div className="ig-bar-row" key={label}><span>{label}</span><div className="ig-bar"><i style={{ width: shown ? `${(v / barMax) * 100}%` : 0, transitionDelay: `${i * 90}ms` }} /></div><strong>{v}</strong></div>)}</div>
      <div className="ig-effort"><span>Effort range</span><div className="ig-effort-track"><i style={{ left: `${(m.planning_effort_low_hours / effortMax) * 100}%`, width: shown ? `${((m.planning_effort_high_hours - m.planning_effort_low_hours) / effortMax) * 100}%` : 0 }} /></div><strong>{m.planning_effort_low_hours}–{m.planning_effort_high_hours}h</strong></div>
    </div>
  </div>
}
