import React, { useEffect, useState } from 'react'
import {
  ArrowRight, Boxes, ClipboardCheck, FileCheck2, FileText,
  GitCompareArrows, LockKeyhole, Menu, MessageSquare, ShieldAlert, ShieldCheck,
  Target, X, Zap, Check, Search,
} from 'lucide-react'
import './landing.css'

type LandingProps = {
  onLaunch: () => void
}

const features = [
  { icon: FileCheck2, title: 'Requirement intelligence', text: 'Every finding links back to the exact client wording. Confirmed, unclear and missing items stay separate.' },
  { icon: ShieldAlert, title: 'Pre-mortem lab', text: 'Test two plausible readings of one request and see which one becomes rework before anyone builds it.' },
  { icon: GitCompareArrows, title: 'What-if simulation', text: 'Try another interpretation or possible client answer and see how the scope could change.' },
  { icon: MessageSquare, title: 'Clarification centre', text: 'Ranked questions with blockers first. Ask only what applies and verify every client answer.' },
  { icon: ClipboardCheck, title: 'Scope assurance', text: 'Two readiness gates, one for estimate and one for development, so a clear price never hides a blocked start.' },
  { icon: FileText, title: 'Versioned brief', text: 'Edit, checkpoint and export a reviewed project brief as Markdown whenever you are ready to commit.' },
]

const stats = [
  { value: '01', label: 'Original request' },
  { value: '02', label: 'Readiness checks' },
  { value: '03', label: 'Evidence states' },
  { value: '04', label: 'Review before commit' },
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
          <button type="button" onClick={goTrust}>Why it works</button>
        </nav>
        <div className="lp-nav-right">
          <button className="lp-btn lp-btn-primary" type="button" onClick={props.onLaunch}>Start now <ArrowRight size={15} /></button>
          <button className="lp-menu-btn" type="button" onClick={toggleMenu} aria-label="Menu">{menuOpen ? <X size={20} /> : <Menu size={20} />}</button>
        </div>
      </div>
      {menuOpen && <div className="lp-mobile-menu">
        <button type="button" onClick={goFeatures}>Features</button>
        <button type="button" onClick={goTrust}>Why it works</button>
        <button type="button" className="lp-mobile-cta" onClick={props.onLaunch}>Start now</button>
        <button type="button" className="lp-mobile-close" onClick={closeMenu}>Close</button>
      </div>}
    </header>

    <section className="lp-hero">
      <div className="lp-hero-grid" />
      <div className="lp-hero-inner">
        <div className="lp-hero-copy">
          <span className="lp-pill"><Zap size={13} /> Evidence first scope intelligence</span>
          <h1>Know the scope <span>before</span> you quote it.</h1>
          <p>Start with the message you received. Understand what is clear, find what is missing, explore possible outcomes and prepare a brief that reflects what was actually agreed.</p>
          <div className="lp-hero-actions">
            <button className="lp-btn lp-btn-primary lp-btn-lg" type="button" onClick={props.onLaunch}>Start now <ArrowRight size={16} /></button>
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
            <div className="lp-mock-body lp-mock-empty-body">
              <div className="lp-mock-source lp-mock-source-empty">
                <small>YOUR ORIGINAL REQUEST</small>
                <div className="lp-empty-doc"><FileText size={21}/><div><strong>Start with the client's message</strong><span>Paste the brief exactly as you received it</span></div></div>
              </div>
              <div className="lp-empty-result">
                <div className="lp-empty-result-icon"><FileCheck2 size={18}/></div>
                <div><strong>Requirements</strong><span>Your findings will appear here</span></div>
                <i>Not analysed</i>
              </div>
              <div className="lp-empty-result">
                <div className="lp-empty-result-icon amber"><GitCompareArrows size={18}/></div>
                <div><strong>Open decisions</strong><span>Unclear details will be highlighted</span></div>
                <i>Not analysed</i>
              </div>
              <div className="lp-empty-result">
                <div className="lp-empty-result-icon violet"><ShieldAlert size={18}/></div>
                <div><strong>Delivery risks</strong><span>Possible outcomes will be explored</span></div>
                <i>Not analysed</i>
              </div>
              <div className="lp-mock-ready"><span><Check size={13}/> Guest workspace</span><span>No account required</span></div>
            </div>
          </div>
          <div className="lp-float lp-float-a"><LockKeyhole size={16} /><span>Your own project</span></div>
          <div className="lp-float lp-float-b"><FileText size={16} /><span>Start with one request</span></div>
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
        <p>The practical tools to test assumptions, confirm decisions and protect the agreed scope.</p>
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
        <div className="lp-gates lp-gates-empty">
          <div className="lp-gate"><div className="lp-gate-top"><Target size={18}/><strong>Estimate readiness</strong><em>Based on your scope</em></div><p>See whether the request is clear enough to prepare an estimate.</p></div>
          <div className="lp-gate"><div className="lp-gate-top"><Boxes size={18}/><strong>Development readiness</strong><em>Based on open decisions</em></div><p>See which decisions still need to be resolved before work begins.</p></div>
        </div>
      </div>
    </section>

    <section className="lp-cta">
      <div className="lp-cta-inner">
        <h2>Stop guessing. Start confirming.</h2>
        <p>Open a guest workspace with an editable starting request. No account is needed.</p>
        <button className="lp-btn lp-btn-white lp-btn-lg" type="button" onClick={props.onLaunch}>Start now <ArrowRight size={16} /></button>
      </div>
    </section>

    <footer className="lp-footer">
      <div className="lp-footer-inner">
        <span className="lp-footer-brand"><span className="lp-brand-mark small">B</span> BriefReady</span>
        <span>Evidence first scope intelligence</span>
        <span>Clear scope. Better commitments.</span>
      </div>
    </footer>
  </div>
}

export default Landing
