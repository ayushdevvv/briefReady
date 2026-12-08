import React, { useEffect, useState } from 'react'
import {
  ArrowRight, BadgeCheck, Bot, Boxes, ClipboardCheck, FileCheck2, FileText, GitBranch,
  GitCompareArrows, Lightbulb, LockKeyhole, Menu, MessageSquare, ShieldAlert, ShieldCheck,
  Target, X, Zap, Check, Search,
} from 'lucide-react'
import './landing.css'

type LandingProps = {
  onLaunch: () => void
}

const features = [
  { icon: FileCheck2, title: 'Requirement intelligence', text: 'Every finding links back to the exact client wording. Confirmed, unclear and missing items stay separate.' },
  { icon: ShieldAlert, title: 'AI pre mortem lab', text: 'Test two plausible readings of one request and see which one becomes rework before anyone builds it.' },
  { icon: Bot, title: 'Agent studio', text: 'A research aware agent plans, reasons and validates evidence, then hands a review package to a human.' },
  { icon: MessageSquare, title: 'Clarification centre', text: 'Ranked questions with blockers first. Ask only what applies and verify every client answer.' },
  { icon: ClipboardCheck, title: 'Scope assurance', text: 'Two readiness gates, one for estimate and one for development, so a clear price never hides a blocked start.' },
  { icon: FileText, title: 'Versioned brief', text: 'Edit, checkpoint and export a reviewed project brief as Markdown whenever you are ready to commit.' },
]

const steps = [
  { icon: Search, title: 'Analyse', text: 'Paste the client request. Requirements are extracted with source quotes.' },
  { icon: GitCompareArrows, title: 'Simulate', text: 'Compare failure paths and see the downstream impact of each reading.' },
  { icon: MessageSquare, title: 'Clarify', text: 'Send the highest value questions first and record each response.' },
  { icon: ShieldCheck, title: 'Validate', text: 'Check evidence, dependencies and both readiness gates.' },
  { icon: BadgeCheck, title: 'Finalise', text: 'Version the brief and export it for the client.' },
]

const stats = [
  { value: '5', label: 'Stage workflow' },
  { value: '2', label: 'Readiness gates' },
  { value: '100%', label: 'Evidence linked findings' },
  { value: '0', label: 'Silent scope changes' },
]

function Landing(props: LandingProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  useEffect(function watchScroll() {
    function handleScroll() {
      setScrolled(window.scrollY > 8)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll)
    return function cleanup() {
      window.removeEventListener('scroll', handleScroll)
    }
  }, [])

  function goTo(id: string) {
    setMenuOpen(false)
    const element = document.getElementById(id)
    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  function toggleMenu() {
    setMenuOpen(!menuOpen)
  }

  function closeMenu() {
    setMenuOpen(false)
  }

  function goFeatures() { goTo('features') }
  function goWorkflow() { goTo('workflow') }
  function goTrust() { goTo('trust') }
  function goTop() { window.scrollTo({ top: 0, behavior: 'smooth' }) }

  return <div className="lp">
    <header className={scrolled ? 'lp-nav lp-nav-scrolled' : 'lp-nav'}>
      <div className="lp-nav-inner">
        <button className="lp-brand" onClick={goTop} type="button">
          <span className="lp-brand-mark">B</span>
          <span className="lp-brand-text"><strong>BriefReady</strong><small>SCOPE INTELLIGENCE</small></span>
        </button>
        <nav className="lp-nav-links">
          <button type="button" onClick={goFeatures}>Features</button>
          <button type="button" onClick={goWorkflow}>Workflow</button>
          <button type="button" onClick={goTrust}>Why it works</button>
        </nav>
        <div className="lp-nav-right">
          <button className="lp-btn lp-btn-primary" type="button" onClick={props.onLaunch}>Open workspace <ArrowRight size={15} /></button>
          <button className="lp-menu-btn" type="button" onClick={toggleMenu} aria-label="Menu">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </div>
      {menuOpen && <div className="lp-mobile-menu">
        <button type="button" onClick={goFeatures}>Features</button>
        <button type="button" onClick={goWorkflow}>Workflow</button>
        <button type="button" onClick={goTrust}>Why it works</button>
        <button type="button" className="lp-mobile-cta" onClick={props.onLaunch}>Open workspace</button>
        <button type="button" className="lp-mobile-close" onClick={closeMenu}>Close</button>
      </div>}
    </header>

    <section className="lp-hero">
      <div className="lp-hero-grid" />
      <div className="lp-hero-inner">
        <div className="lp-hero-copy">
          <span className="lp-pill"><Zap size={13} /> Evidence first scope intelligence</span>
          <h1>Know the scope <span>before</span> you quote it.</h1>
          <p>BriefReady turns a vague client request into a verified, evidence backed brief. Find the gaps, simulate the failure paths and confirm every decision before estimation or development begins.</p>
          <div className="lp-hero-actions">
            <button className="lp-btn lp-btn-primary lp-btn-lg" type="button" onClick={props.onLaunch}>Start with a sample project <ArrowRight size={16} /></button>
            <button className="lp-btn lp-btn-outline lp-btn-lg" type="button" onClick={goFeatures}>Explore features</button>
          </div>
          <div className="lp-hero-checks">
            <span><Check size={14} /> No sign up needed</span>
            <span><Check size={14} /> Private guest session</span>
            <span><Check size={14} /> Human approved changes</span>
          </div>
        </div>

        <div className="lp-hero-visual">
          <div className="lp-mock">
            <div className="lp-mock-bar"><i /><i /><i /><span>Requirement intelligence</span></div>
            <div className="lp-mock-body">
              <div className="lp-mock-source">
                <small>CLIENT REQUEST</small>
                <p>We need a <mark>website for our clinic</mark> with <mark className="warn">online payments</mark> and <mark>appointment booking</mark>.</p>
              </div>
              <div className="lp-mock-row"><span className="dot ok"><Check size={11} /></span><div><strong>Appointment booking</strong><small>Source confirmed</small></div><em className="ok">Confirmed</em></div>
              <div className="lp-mock-row"><span className="dot warn"><Lightbulb size={11} /></span><div><strong>Online payments</strong><small>Products or consultations?</small></div><em className="warn">Unclear</em></div>
              <div className="lp-mock-row"><span className="dot bad"><ShieldAlert size={11} /></span><div><strong>Admin dashboard</strong><small>Not stated by the client</small></div><em className="bad">Missing</em></div>
              <div className="lp-mock-gates">
                <div><small>Estimate</small><div className="bar"><span style={{ width: '72%' }} /></div></div>
                <div><small>Development</small><div className="bar"><span style={{ width: '38%' }} /></div></div>
              </div>
            </div>
          </div>
          <div className="lp-float lp-float-a"><ShieldCheck size={16} /><span>Evidence verified</span></div>
          <div className="lp-float lp-float-b"><GitBranch size={16} /><span>2 failure paths found</span></div>
        </div>
      </div>

      <div className="lp-stats">
        {stats.map(function renderStat(item) {
          return <div key={item.label}><strong>{item.value}</strong><span>{item.label}</span></div>
        })}
      </div>
    </section>

    <section className="lp-section" id="features">
      <div className="lp-section-head">
        <span className="lp-eyebrow">FEATURES</span>
        <h2>Everything between the first message and the signed scope</h2>
        <p>Six connected tools that keep facts, hypotheses and decisions apart.</p>
      </div>
      <div className="lp-feature-grid">
        {features.map(function renderFeature(item, index) {
          const Icon = item.icon
          return <div className="lp-feature" key={item.title}>
            <div className="lp-feature-top"><span className="lp-feature-icon"><Icon size={20} /></span><span className="lp-feature-num">0{index + 1}</span></div>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        })}
      </div>
    </section>

    <section className="lp-section lp-section-tint" id="workflow">
      <div className="lp-section-head">
        <span className="lp-eyebrow">WORKFLOW</span>
        <h2>Five stages, one source of truth</h2>
        <p>Move from a raw request to a commitment ready brief without losing the evidence trail.</p>
      </div>
      <div className="lp-steps">
        {steps.map(function renderStep(item, index) {
          const Icon = item.icon
          return <div className="lp-step" key={item.title}>
            <div className="lp-step-icon"><Icon size={20} /></div>
            <small>STEP 0{index + 1}</small>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </div>
        })}
      </div>
    </section>

    <section className="lp-section" id="trust">
      <div className="lp-split">
        <div className="lp-split-copy">
          <span className="lp-eyebrow">WHY IT WORKS</span>
          <h2>A clear estimate does not mean development can start.</h2>
          <p>BriefReady tracks two separate gates. You can price with confidence while still seeing which decisions block the build.</p>
          <ul>
            <li><Target size={16} /> Estimate readiness and development readiness, measured apart</li>
            <li><LockKeyhole size={16} /> Only source backed or client verified decisions enter confirmed scope</li>
            <li><Boxes size={16} /> Simulations never change project facts</li>
          </ul>
        </div>
        <div className="lp-gates">
          <div className="lp-gate">
            <div className="lp-gate-top"><Target size={18} /><strong>Estimate readiness</strong><em className="ok">Ready</em></div>
            <div className="bar"><span style={{ width: '100%' }} /></div>
            <small>8 of 8 criteria supported</small>
          </div>
          <div className="lp-gate">
            <div className="lp-gate-top"><Boxes size={18} /><strong>Development readiness</strong><em className="warn">Needs decision</em></div>
            <div className="bar"><span style={{ width: '58%' }} /></div>
            <small>7 of 12 criteria supported</small>
          </div>
        </div>
      </div>
    </section>

    <section className="lp-cta">
      <div className="lp-cta-inner">
        <h2>Stop guessing. Start confirming.</h2>
        <p>Open a private guest workspace with a sample project already analysed.</p>
        <button className="lp-btn lp-btn-white lp-btn-lg" type="button" onClick={props.onLaunch}>Open workspace <ArrowRight size={16} /></button>
      </div>
    </section>

    <footer className="lp-footer">
      <div className="lp-footer-inner">
        <span className="lp-footer-brand"><span className="lp-brand-mark small">B</span> BriefReady</span>
        <span>Evidence first scope intelligence</span>
        <span>Team NAVKALP 2026</span>
      </div>
    </footer>
  </div>
}

export default Landing
