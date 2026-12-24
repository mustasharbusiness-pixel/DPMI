'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Deposit = {
  id: string
  investor_id: string
  asset_code: string
  amount: number
  reference: string
  status: string
  admin_note: string | null
  created_at: string
  processed_at: string | null
  profiles?: { full_name: string | null }[] | null
}

const statuses = ['pending', 'approved', 'rejected', 'completed', 'cancelled'] as const

export default function AdminDepositsPage() {
  const router = useRouter()
  const [deposits, setDeposits] = useState<Deposit[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [filter, setFilter] = useState('all')

  useEffect(() => {
    let active = true

    async function load() {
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
        .from('deposit_requests')
        .select('id, investor_id, asset_code, amount, reference, status, admin_note, created_at, processed_at, profiles(full_name)')
        .order('created_at', { ascending: false })

      if (!active) return
      if (queryError) {
        setError(queryError.message)
      } else {
        setDeposits((data as Deposit[]) || [])
        setError('')
      }
      setLoading(false)
    }

    void load()

    return () => {
      active = false
    }
  }, [router])

  async function updateStatus(id: string, status: string, note: string) {
    setBusy(true)
    setError('')
    setMessage('')

    if (status === 'approved') {
      const { error: rpcError } = await supabase.rpc('approve_deposit_request', {
        p_deposit_id: id,
      })
      if (rpcError) {
        setError(rpcError.message)
        setBusy(false)
        return
      }
      setMessage('Deposit approved and credited to investor ledger.')
    } else if (status === 'rejected') {
      const { error: rpcError } = await supabase.rpc('reject_deposit_request', {
        p_deposit_id: id,
        p_admin_note: note,
      })
      if (rpcError) {
        setError(rpcError.message)
        setBusy(false)
        return
      }
      setMessage('Deposit rejected.')
    } else {
      const { error: updateError } = await supabase
        .from('deposit_requests')
        .update({ status, admin_note: note, processed_at: new Date().toISOString() })
        .eq('id', id)
      if (updateError) {
        setError(updateError.message)
        setBusy(false)
        return
      }
      setMessage(`Deposit marked as ${status}.`)
    }

    await new Promise((resolve) => setTimeout(resolve, 300))
    if (!busy) return
    const { data, error: queryError } = await supabase
      .from('deposit_requests')
      .select('id, investor_id, asset_code, amount, reference, status, admin_note, created_at, processed_at, profiles(full_name)')
      .order('created_at', { ascending: false })
    if (!queryError) {
      setDeposits((data as Deposit[]) || [])
    }
    setBusy(false)
  }

  const visible = filter === 'all' ? deposits : deposits.filter((d) => d.status === filter)

  if (loading) {
    return (
      <main className="min-h-screen bg-[#071426] p-10 text-white">
        Loading deposit requests...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#071426] p-6 text-white md:p-10">
      <button onClick={() => router.push('/admin')} className="mb-8 text-sm text-[#d4b46a]">
        &lt;- Back to Dashboard
      </button>

      <h1 className="text-3xl font-bold text-[#d4b46a]">Deposit Requests</h1>
      <p className="mt-2 text-slate-400">
        Review and approve investor deposit requests.
      </p>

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
        {visible.length === 0 ? (
          <p className="p-6 text-slate-400">No deposit requests found.</p>
        ) : (
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-[#10243b] text-[#d4b46a]">
              <tr>
                <th className="p-4">Date</th>
                <th className="p-4">Investor</th>
                <th className="p-4">Asset</th>
                <th className="p-4">Amount</th>
                <th className="p-4">Reference</th>
                <th className="p-4">Status</th>
                <th className="p-4">Action</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((d) => (
                <tr key={d.id} className="border-t border-slate-700">
                  <td className="p-4 text-slate-300">{new Date(d.created_at).toLocaleDateString()}</td>
                  <td className="p-4">{d.profiles?.[0]?.full_name || d.investor_id}</td>
                  <td className="p-4">{d.asset_code}</td>
                  <td className="p-4 tabular-nums">{Number(d.amount).toLocaleString()}</td>
                  <td className="p-4 text-slate-300">{d.reference}</td>
                  <td className="p-4 capitalize">{d.status}</td>
                  <td className="p-4">
                    {d.status === 'pending' && (
                      <div className="flex flex-col gap-2">
                        <button
                          disabled={busy}
                          onClick={() => updateStatus(d.id, 'approved', '')}
                          className="rounded-lg bg-[#d4b46a] px-4 py-2 font-semibold text-[#071426] text-xs disabled:opacity-50"
                        >
                          Approve
                        </button>
                        <button
                          disabled={busy}
                          onClick={() => {
                            const note = window.prompt('Rejection reason:')
                            if (note !== null) {
                              void updateStatus(d.id, 'rejected', note)
                            }
                          }}
                          className="rounded-lg border border-red-500/40 px-4 py-2 text-red-400 text-xs disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {d.status !== 'pending' && <span className="text-slate-400">{d.processed_at ? new Date(d.processed_at).toLocaleDateString() : '-'}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Approving a deposit credits the investor&apos;s capital ledger for the requested asset and amount.
      </p>
    </main>
  )
}
