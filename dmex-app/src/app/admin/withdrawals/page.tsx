'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Withdrawal = {
  id: string
  investor_id: string
  asset_code: string
  amount: number
  request_type: string
  status: string
  investor_note: string | null
  admin_note: string | null
  created_at: string
  processed_at: string | null
  profiles?: { full_name: string | null }[] | null
}

const statuses = ['pending', 'approved', 'rejected', 'paid', 'completed', 'cancelled'] as const

export default function AdminWithdrawalsPage() {
  const router = useRouter()
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [filter, setFilter] = useState('all')

  async function loadWithdrawals() {
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      router.replace('/')
      return
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .single()

    if (profile?.role !== 'admin' || profile.is_active === false) {
      router.replace('/')
      return
    }

    const { data, error: queryError } = await supabase
      .from('withdrawal_requests')
      .select('id, investor_id, asset_code, amount, request_type, status, investor_note, admin_note, created_at, processed_at, profiles(full_name)')
      .order('created_at', { ascending: false })

    if (queryError) {
      setError(queryError.message)
    } else {
      setWithdrawals((data as Withdrawal[]) || [])
      setError('')
    }
    setLoading(false)
  }

  useEffect(() => {
    let active = true

    async function init() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!active) return
      if (!user) {
        router.replace('/')
        return
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, is_active')
        .eq('id', user.id)
        .single()

      if (!active) return
      if (profile?.role !== 'admin' || profile.is_active === false) {
        router.replace('/')
        return
      }

      const { data, error: queryError } = await supabase
        .from('withdrawal_requests')
        .select('id, investor_id, asset_code, amount, request_type, status, investor_note, admin_note, created_at, processed_at, profiles(full_name)')
        .order('created_at', { ascending: false })

      if (!active) return
      if (queryError) {
        setError(queryError.message)
      } else {
        setWithdrawals((data as Withdrawal[]) || [])
        setError('')
      }
      setLoading(false)
    }

    void init()

    return () => {
      active = false
    }
  }, [router])

  async function updateStatus(id: string, decision: 'approved' | 'rejected', note = '') {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('review_withdrawal_request', {
        p_request_id: id,
        p_decision: decision,
        p_admin_note: note,
      })
      if (rpcError) throw rpcError
      setMessage(decision === 'approved' ? 'Withdrawal approved. The amount remains reserved until payment.' : 'Withdrawal rejected. The reserved amount is released.')
      await loadWithdrawals()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review withdrawal.')
    } finally {
      setBusy(false)
    }
  }

  async function payWithdrawal(id: string) {
    if (!window.confirm('Confirm that this withdrawal has actually been paid to the investor?')) return
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const { error: rpcError } = await supabase.rpc('pay_withdrawal_request', { p_request_id: id })
      if (rpcError) throw rpcError
      setMessage('Payment recorded and investor ledger debited.')
      await loadWithdrawals()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record withdrawal payment.')
    } finally {
      setBusy(false)
    }
  }

  const visible = filter === 'all' ? withdrawals : withdrawals.filter((w) => w.status === filter)

  return (
    <main className="min-h-screen bg-[#071426] p-6 text-white md:p-10">
      <button onClick={() => router.push('/admin')} className="mb-8 text-sm text-[#d4b46a]">
        &lt;- Back to Dashboard
      </button>

      <h1 className="text-3xl font-bold text-[#d4b46a]">Withdrawal Requests</h1>
      <p className="mt-2 text-slate-400">Approve or reject requests, then record payment only after funds have actually been paid.</p>

      {error && <p className="mt-5 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}
      {message && <p className="mt-5 rounded-lg bg-emerald-950/50 p-3 text-emerald-300">{message}</p>}

      <div className="mt-6 flex flex-wrap gap-2">
        {['all', ...statuses].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`rounded-lg border px-4 py-2 text-sm capitalize ${
              filter === s ? 'border-[#d4b46a] bg-[#d4b46a] text-[#071426]' : 'border-slate-600 text-slate-300'
            }`}
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl border border-slate-700">
        {loading ? (
          <p className="p-6 text-slate-400">Loading withdrawal requests...</p>
        ) : visible.length === 0 ? (
          <p className="p-6 text-slate-400">No withdrawal requests found.</p>
        ) : (
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-[#10243b] text-[#d4b46a]">
              <tr>
                <th className="p-4">Date</th>
                <th className="p-4">Investor</th>
                <th className="p-4">Type</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Status</th>
                <th className="p-4">Note</th>
                <th className="p-4">Update</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((w) => (
                <tr key={w.id} className="border-t border-slate-700">
                  <td className="p-4 text-slate-300">{new Date(w.created_at).toLocaleDateString()}</td>
                  <td className="p-4">{w.profiles?.[0]?.full_name || w.investor_id}</td>
                  <td className="p-4 capitalize">{w.request_type}</td>
                  <td className="p-4 tabular-nums">
                    {Number(w.amount).toLocaleString()} {w.asset_code}
                  </td>
                  <td className="p-4 capitalize">{w.status}</td>
                  <td className="p-4 text-slate-400">{w.investor_note || '-'}</td>
                  <td className="p-4">
                    {w.status === 'pending' && (
                      <div className="flex flex-col gap-2">
                        <button disabled={busy} onClick={() => updateStatus(w.id, 'approved')} className="rounded-lg bg-[#d4b46a] px-3 py-2 text-xs font-semibold text-[#071426] disabled:opacity-50">Approve</button>
                        <button disabled={busy} onClick={() => { const note = window.prompt('Rejection reason:'); if (note !== null) void updateStatus(w.id, 'rejected', note) }} className="rounded-lg border border-red-500/40 px-3 py-2 text-xs text-red-300 disabled:opacity-50">Reject</button>
                      </div>
                    )}
                    {w.status === 'approved' && (
                      <button disabled={busy} onClick={() => void payWithdrawal(w.id)} className="rounded-lg bg-[#d4b46a] px-3 py-2 text-xs font-semibold text-[#071426] disabled:opacity-50">Confirm payment</button>
                    )}
                    {['rejected','paid','completed','cancelled'].includes(w.status) && <span className="text-slate-400">Finalized</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Approvals reserve the investor balance. Use Confirm payment only after the investor has actually received the funds; this posts the single ledger debit.
      </p>
    </main>
  )
}
