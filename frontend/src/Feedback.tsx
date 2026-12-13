import React, { useEffect, useState } from 'react'
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import './feedback.css'

const defaultMessages = [
  'Working on it',
  'Analysing your request',
  'Checking the evidence',
  'Mapping failure scenarios',
  'Almost there',
]

type SpinnerProps = {
  messages?: string[]
  fullScreen?: boolean
  title?: string
}

export function LoadingSpinner(props: SpinnerProps) {
  const list = props.messages && props.messages.length ? props.messages : defaultMessages
  const [index, setIndex] = useState(0)

  useEffect(function rotate() {
    setIndex(0)
    const timer = window.setInterval(function next() {
      setIndex(function step(value) {
        return value < list.length - 1 ? value + 1 : value
      })
    }, 1900)
    return function cleanup() {
      window.clearInterval(timer)
    }
  }, [list.length])

  const body = <div className="fb-loader" role="status" aria-live="polite">
    <div className="fb-spinner">
      <span className="fb-ring fb-ring-outer" />
      <span className="fb-ring fb-ring-inner" />
      <span className="fb-core">B</span>
    </div>
    <strong className="fb-loader-title">{props.title || 'BriefReady'}</strong>
    <div className="fb-message-window">
      <span className="fb-message" key={index}>{list[index]}<i className="fb-dots"><b>.</b><b>.</b><b>.</b></i></span>
    </div>
    <div className="fb-track"><span /></div>
  </div>

  if (props.fullScreen) {
    return <div className="fb-overlay">{body}</div>
  }
  return body
}

type ToastProps = {
  message: string
  kind: 'success' | 'error' | 'info'
  onClose: () => void
}

export function CenterToast(props: ToastProps) {
  const duration = props.kind === 'error' ? 9000 : 3800

  useEffect(function autoClose() {
    const timer = window.setTimeout(props.onClose, duration)
    return function cleanup() {
      window.clearTimeout(timer)
    }
  }, [props.message, props.kind])

  let Icon = Info
  let title = 'Heads up'
  if (props.kind === 'success') {
    Icon = CheckCircle2
    title = 'Done'
  }
  if (props.kind === 'error') {
    Icon = AlertCircle
    title = 'Something went wrong'
  }

  return <div className="fb-toast-wrap" onClick={props.onClose}>
    <div className={'fb-toast fb-toast-' + props.kind} role="alert" key={props.message} onClick={function stop(event) { event.stopPropagation() }}>
      <button className="fb-toast-close" type="button" onClick={props.onClose} aria-label="Dismiss"><X size={15} /></button>
      <div className="fb-toast-icon"><Icon size={30} strokeWidth={2.2} /></div>
      <strong>{title}</strong>
      <p>{props.message}</p>
      <div className="fb-toast-timer"><span style={{ animationDuration: duration + 'ms' }} /></div>
    </div>
  </div>
}
