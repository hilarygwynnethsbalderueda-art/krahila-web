'use client'

import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react'

export interface ToastMessage {
  id: string
  type: 'success' | 'error' | 'info'
  message: string
}

interface Props {
  toasts: ToastMessage[]
  onDismiss: (id: string) => void
}

const STYLES = {
  success: {
    bg: '#ECFDF5',
    border: 'rgba(20,116,61,0.25)',
    color: '#14743D',
    Icon: CheckCircle2,
  },
  error: {
    bg: '#FEF2F2',
    border: 'rgba(170,39,57,0.25)',
    color: '#AA2739',
    Icon: AlertCircle,
  },
  info: {
    bg: '#F0EDFF',
    border: 'rgba(93,70,180,0.28)',
    color: '#44318A',
    Icon: Info,
  },
}

export default function ToastContainer({ toasts, onDismiss }: Props) {
  if (toasts.length === 0) return null

  return (
    <div
      aria-live="polite"
      className="fixed top-20 right-4 z-[70] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
    >
      {toasts.map((t) => {
        const s = STYLES[t.type]
        const Icon = s.Icon
        return (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl text-xs font-medium shadow-lg animate-fade-in"
            style={{
              background: s.bg,
              color: s.color,
              border: `1px solid ${s.border}`,
            }}
          >
            <Icon size={15} className="shrink-0 mt-0.5" />
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              onClick={() => onDismiss(t.id)}
              aria-label="Dismiss notification"
              className="opacity-70 hover:opacity-100 shrink-0"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
