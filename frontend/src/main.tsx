import React from 'react'
import ReactDOM from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import './styles.css'
import App from './App'
import './ui.css'

// If a page ever crashes, offer a reload instead of a blank screen.
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return <div style={{ padding: 32 }}><h2>This page could not load</h2><p>Your saved work is not affected.</p><button type="button" onClick={() => window.location.reload()}>Reload</button></div>
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ErrorBoundary><App /></ErrorBoundary>,
)
