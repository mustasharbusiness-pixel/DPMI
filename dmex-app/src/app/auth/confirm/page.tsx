'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

export default function ConfirmInvitationPage() {
  const router = useRouter()
  const [ready, setReady] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    async function verifyInvitation() {
      const url = new URL(window.location.href)
      const tokenHash = url.searchParams.get('token_hash')
      const type = url.searchParams.get('type')
      const hashParams = new URLSearchParams(url.hash.substring(1))

      if (tokenHash && type === 'invite') {
        const { error } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'invite',
        })

        if (error) {
          setError(error.message)
          return
        }
      } else {
        const accessToken = hashParams.get('access_token')
        const refreshToken = hashParams.get('refresh_token')

        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          })

          if (error) {
            setError(error.message)
            return
          }
        }
      }

      const { data: { session } } = await supabase.auth.getSession()

      if (!session) {
        setError('Invitation link is invalid or expired. Please request a new invitation.')
        return
      }

      setReady(true)
    }

    verifyInvitation()
  }, [])

  async function setNewPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError('')

    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }

    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    setLoading(true)

    const { error } = await supabase.auth.updateUser({ password })

    if (error) {
      setError(error.message)
      setLoading(false)
      return
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()

      router.replace(profile?.role === 'admin' ? '/admin' : '/investor')
    } else {
      router.replace('/investor')
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#071426] p-6 text-white">
      <section className="w-full max-w-md rounded-2xl border border-[#c5a45e]/30 bg-[#10243b] p-8">
        <h1 className="text-3xl font-bold text-[#d4b46a]">DMEX</h1>
        <h2 className="mt-6 text-xl font-semibold">Create Your Password</h2>
        <p className="mt-2 text-sm text-slate-400">
          Set a secure password to access your investor account.
        </p>

        {!ready && !error && (
          <p className="mt-6 text-slate-300">Verifying your invitation...</p>
        )}

        {ready && (
          <form onSubmit={setNewPassword} className="mt-6 space-y-4">
            <input
              type="password"
              placeholder="New password (minimum 8 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-slate-600 bg-[#071426] p-3 text-white"
            />

            <input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              autoComplete="new-password"
              className="w-full rounded-lg border border-slate-600 bg-[#071426] p-3 text-white"
            />

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#d4b46a] p-3 font-semibold text-[#071426] disabled:opacity-50"
            >
              {loading ? 'Saving...' : 'Set Password'}
            </button>
          </form>
        )}

        {error && (
          <p className="mt-5 break-words text-sm text-red-400">{error}</p>
        )}
      </section>
    </main>
  )
}
