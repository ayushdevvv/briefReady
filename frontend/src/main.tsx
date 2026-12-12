import React from 'react'
import ReactDOM from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import './styles.css'
import App from './App'
import ClientDiscovery from './ClientDiscovery'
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

const discoveryMatch = window.location.pathname.match(/^\/discover\/([^/]+)\/([^/]+)\/?$/)
const root = ReactDOM.createRoot(document.getElementById('root')!)

root.render(
  <ErrorBoundary>{discoveryMatch
    ? <ClientDiscovery projectId={decodeURIComponent(discoveryMatch[1])} token={decodeURIComponent(discoveryMatch[2])} />
    : <App />}</ErrorBoundary>,
)
