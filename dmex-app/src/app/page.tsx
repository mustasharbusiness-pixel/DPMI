'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function LoginPage() {
  const router = useRouter()
  const [resetMode, setResetMode] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    const { data, error: loginError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    if (loginError || !data.user) {
      setError(loginError?.message || 'Login failed')
      setLoading(false)
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', data.user.id)
      .single()

    if (profileError || !profile) {
      setError('Could not load your account permissions.')
      await supabase.auth.signOut()
      setLoading(false)
      return
    }

    if (profile.role === 'admin') {
      router.replace('/admin')
    } else {
      router.replace('/investor')
    }
  }

  async function sendResetLink(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError('')
    setMessage('')

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth/confirm`,
    })

    if (resetError) {
      setError(resetError.message)
    } else {
      setMessage('Password reset link sent to your email.')
      setEmail('')
    }
    setLoading(false)
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#071426] px-5 py-10 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#b99a55]/30 bg-[#10243b] p-8 shadow-2xl">
        <div className="mb-8 text-center">
          <div className="mb-3 text-3xl font-bold tracking-widest text-[#d4b46a]">
            DMEX
          </div>
          <h1 className="text-2xl font-semibold">Investment Portfolio</h1>
          <p className="mt-2 text-sm text-slate-400">
            Secure account access
          </p>
        </div>

        {!resetMode ? (
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="mb-2 block text-sm text-slate-300">Email</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-600 bg-[#071426] px-4 py-3 outline-none focus:border-[#d4b46a]"
                placeholder="Enter your email"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm text-slate-300">Password</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-600 bg-[#071426] px-4 py-3 outline-none focus:border-[#d4b46a]"
                placeholder="Enter your password"
              />
            </div>

            {error && (
              <p className="rounded-lg bg-red-950/60 p-3 text-sm text-red-300">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#c5a45e] px-4 py-3 font-semibold text-[#071426] transition hover:bg-[#dfc27e] disabled:opacity-50"
            >
              {loading ? 'Signing in...' : 'Sign In'}
            </button>

            <p className="mt-4 text-center">
              <button
                type="button"
                onClick={() => { setResetMode(true); setError(''); setMessage(''); }}
                className="text-sm text-[#d4b46a] hover:underline"
              >
                Forgot your password?
              </button>
            </p>
          </form>
        ) : (
          <>
            <form onSubmit={sendResetLink} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm text-slate-300">Email</label>
                <input
                  type="email"
                  required
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-600 bg-[#071426] px-4 py-3 outline-none focus:border-[#d4b46a]"
                  placeholder="Enter your email"
                />
              </div>

              {error && (
                <p className="rounded-lg bg-red-950/60 p-3 text-sm text-red-300">
                  {error}
                </p>
              )}

              {message && (
                <p className="rounded-lg bg-emerald-950/50 p-3 text-sm text-emerald-300">
                  {message}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-[#c5a45e] px-4 py-3 font-semibold text-[#071426] transition hover:bg-[#dfc27e] disabled:opacity-50"
              >
                {loading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>

            <p className="mt-4 text-center">
              <button
                type="button"
                onClick={() => { setResetMode(false); setError(''); setMessage(''); }}
                className="text-sm text-[#d4b46a] hover:underline"
              >
                Back to sign in
              </button>
            </p>
          </>
        )}

        <p className="mt-8 text-center text-xs text-slate-500">
          DMEX Investment Portfolio - Secure Management System
        </p>
      </div>
    </main>
  )
}
