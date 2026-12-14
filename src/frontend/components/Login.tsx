'use client';

import { useState } from 'react';
import { Eye, EyeOff, LoaderCircle, Shield } from 'lucide-react';
import { authRequest } from '@frontend/lib/auth-request';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (loading) return;
    setLoading(true);
    try {
      const result = await authRequest({ action: 'login', email, password, remember: rememberMe });
      if (result.error) setError(result.error);
      else window.location.replace('/dashboard');
    } catch {
      setError('Sign-in is unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--krahila-canvas)' }}>
      {/* Left panel */}
      <div className="hidden lg:flex flex-col justify-center w-[480px] p-12 relative overflow-hidden" style={{ background: 'var(--krahila-panel)', borderRight: '1px solid rgba(23,32,51,0.06)' }}>
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-[-80px] left-[-80px] w-[400px] h-[400px] rounded-full opacity-20" style={{ background: 'radial-gradient(circle, #5D46B4, transparent)' }} />
          <div className="absolute bottom-[-60px] right-[-60px] w-[300px] h-[300px] rounded-full opacity-15" style={{ background: 'radial-gradient(circle, #A8375B, transparent)' }} />
          <div className="login-grid absolute inset-0 opacity-[0.04]" />
        </div>

        <div className="relative z-10 space-y-4">
          {[
            { org: 'Krahila Cosmetics', accent: '#A8375B', label: 'Beauty & Luxury' },
            { org: 'Krahila Clothing', accent: '#3656AC', label: 'Fashion & Style' },
            { org: 'Krahila Shoes', accent: '#925005', label: 'Footwear & Sport' },
          ].map(o => (
            <div key={o.org} className="flex items-center gap-3 p-3 rounded-lg" style={{ background: 'rgba(23,32,51,0.03)', border: '1px solid rgba(23,32,51,0.06)' }}>
              <div className="w-2 h-2 rounded-full" style={{ background: o.accent }} />
              <div>
                <div className="text-sm font-medium" style={{ color: 'var(--krahila-ink)' }}>{o.org}</div>
                <div className="text-xs" style={{ color: 'var(--krahila-muted)' }}>{o.label}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right panel – form */}
      <div className="flex-1 flex items-center justify-center p-8">
        <div className="w-full max-w-md animate-fade-in">
          <div className="flex items-center gap-3 mb-8">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center font-bold text-lg" style={{ background: 'linear-gradient(135deg, #5D46B4, #3656AC)', color: '#fff' }}>K</div>
            <span className="font-semibold tracking-widest text-sm" style={{ color: 'var(--krahila-ink)', letterSpacing: '0.12em' }}>KRAHILA</span>
          </div>

          <div className="flex items-center gap-2 mb-2">
            <Shield size={16} style={{ color: '#5D46B4' }} />
            <span className="text-xs font-mono tracking-widest uppercase" style={{ color: '#5D46B4' }}>Super Administrator Access</span>
          </div>

          <h1 className="font-display text-3xl text-left mb-8" style={{ color: 'var(--krahila-ink)' }}>Sign In</h1>

          <form method="post" onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="sign-in-email" className="block text-sm font-medium mb-2 tracking-wide text-[var(--krahila-muted)]">EMAIL ADDRESS</label>
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                id="sign-in-email"
                autoComplete="username"
                required
                maxLength={254}
                placeholder="you@example.com"
                className="w-full px-4 py-3 rounded-xl text-sm transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]"
                style={{
                  background: 'var(--krahila-panel)',
                  border: '1px solid rgba(23,32,51,0.08)',
                  color: 'var(--krahila-ink)',
                }}
                onFocus={e => e.currentTarget.style.borderColor = 'rgba(139,127,232,0.5)'}
                onBlur={e => e.currentTarget.style.borderColor = 'rgba(23,32,51,0.08)'}
              />
            </div>

            <div>
              <label htmlFor="sign-in-password" className="block text-sm font-medium mb-2 tracking-wide text-[var(--krahila-muted)]">PASSWORD</label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  id="sign-in-password"
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full px-4 py-3 pr-12 rounded-xl text-sm transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3]"
                  style={{
                    background: 'var(--krahila-panel)',
                    border: '1px solid rgba(23,32,51,0.08)',
                    color: 'var(--krahila-ink)',
                  }}
                  onFocus={e => e.currentTarget.style.borderColor = 'rgba(139,127,232,0.5)'}
                  onBlur={e => e.currentTarget.style.borderColor = 'rgba(23,32,51,0.08)'}
                />
                <button type="button" aria-label="Show password" aria-pressed={showPw} onClick={() => setShowPw(!showPw)} className="absolute right-1 top-1/2 -translate-y-1/2 grid size-11 place-items-center rounded-lg text-[var(--krahila-muted)] focus-visible:outline-2 focus-visible:outline-[#684BC3]">
                  {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <label className="flex min-h-11 items-center gap-2 text-sm cursor-pointer" style={{ color: 'var(--krahila-muted)' }}>
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className="size-4 rounded accent-[#5D46B4]"
                />
                Remember me
              </label>
              <span className="text-sm" style={{ color: '#5D46B4' }}>Protected access</span>
            </div>

            {error && (
              <div role="alert" className="text-sm px-3 py-2 rounded-lg" style={{ background: 'rgba(239,68,68,0.1)', color: '#AA2739', border: '1px solid rgba(239,68,68,0.2)' }}>{error}</div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-11 py-3 rounded-xl font-semibold text-sm transition-all relative overflow-hidden bg-linear-to-br from-[#5D46B4] to-[#3656AC] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#684BC3] disabled:cursor-wait"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <LoaderCircle className="animate-spin" size={16} />
                  Authenticating…
                </span>
              ) : 'Sign In to Dashboard'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
