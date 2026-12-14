import { LogOut, X } from 'lucide-react';
import { useEffect, useRef } from 'react';

interface Props {
  onConfirm: () => void;
  onCancel: () => void;
  pending: boolean;
  error: string;
}

export default function LogoutModal({ onConfirm, onCancel, pending, error }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { node?.close(); };
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="sign-out-title" onCancel={event => { event.preventDefault(); if (!pending) onCancel(); }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-slate-200 bg-[var(--krahila-panel)] p-6 text-[var(--krahila-ink)] backdrop:bg-black/70 backdrop:backdrop-blur-sm">
      <div className="animate-fade-in">
        <button aria-label="Close sign-out confirmation" disabled={pending} onClick={onCancel} className="absolute right-2 top-2 grid size-11 place-items-center rounded-lg text-[var(--krahila-muted)] focus-visible:outline-2 focus-visible:outline-[#684BC3]">
          <X size={15} />
        </button>

        <div className="flex items-center justify-center mb-4">
          <div className="w-14 h-14 rounded-2xl flex items-center justify-center" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
            <LogOut size={24} style={{ color: '#AA2739' }} />
          </div>
        </div>

        <div className="text-center mb-6">
          <h2 id="sign-out-title" className="font-display text-xl mb-2" style={{ color: 'var(--krahila-ink)' }}>Sign Out?</h2>
          <p className="text-sm" style={{ color: 'var(--krahila-muted)' }}>
            You're about to sign out of the Krahila Management System. Your session will end and you'll be returned to the login screen.
          </p>
        </div>
        {error && <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

        <div className="grid grid-cols-2 gap-3">
          <button
            onClick={onCancel}
            disabled={pending}
            autoFocus
            className="min-h-11 py-2.5 rounded-xl text-sm font-medium transition-all focus-visible:outline-2 focus-visible:outline-[#684BC3]"
            style={{ background: 'rgba(23,32,51,0.06)', color: 'var(--krahila-ink)', border: '1px solid rgba(23,32,51,0.08)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(23,32,51,0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(23,32,51,0.06)'}
          >
            Stay Logged In
          </button>
          <button
            onClick={onConfirm}
            disabled={pending}
            className="min-h-11 py-2.5 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-2 focus-visible:outline-2 focus-visible:outline-[#684BC3]"
            style={{ background: 'rgba(248,113,113,0.12)', color: '#AA2739', border: '1px solid rgba(248,113,113,0.25)' }}
            onMouseEnter={e => e.currentTarget.style.background = 'rgba(248,113,113,0.2)'}
            onMouseLeave={e => e.currentTarget.style.background = 'rgba(248,113,113,0.12)'}
          >
            <LogOut size={14} />
            {pending ? 'Signing out…' : 'Sign Out'}
          </button>
        </div>

        <p className="text-center text-[10px] mt-4" style={{ color: 'var(--krahila-subtle)' }}>
          Krahila Management System · Super Admin Console
        </p>
      </div>
    </dialog>
  );
}
