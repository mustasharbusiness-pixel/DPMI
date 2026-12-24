'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Deposit = {
  id: string
  asset_code: string
  amount: number
  reference: string
  status: string
  admin_note: string | null
  created_at: string
  processed_at: string | null
}

const ASSETS = [
  { code: 'XAU', name: 'Gold', unit: 'g', digits: 3 },
  { code: 'XAG', name: 'Silver', unit: 'kg', digits: 3 },
  { code: 'USD', name: 'US Dollar', unit: 'USD', digits: 2 },
  { code: 'IQD', name: 'Iraqi Dinar', unit: 'IQD', digits: 0 },
]

const show = (value: number, code: string) =>
  value.toLocaleString('en-US', {
    maximumFractionDigits: ASSETS.find((a) => a.code === code)?.digits ?? 2,
  })

const day = (value: string) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' })

export default function InvestorDepositPage() {
  const router = useRouter()
  const [deposits, setDeposits] = useState<Deposit[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const [assetCode, setAssetCode] = useState('USD')
  const [amount, setAmount] = useState('')
  const [reference, setReference] = useState('')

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
        .select('role')
        .eq('id', user.id)
        .single()

      if (!active) return
      if (profile?.role !== 'investor') {
        router.replace('/')
        return
      }

      const { data, error: queryError } = await supabase
        .from('deposit_requests')
        .select('id, asset_code, amount, reference, status, admin_note, created_at, processed_at')
        .eq('investor_id', user.id)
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

  async function submitDeposit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    const amountValue = Number(amount)
    if (!amountValue || amountValue <= 0) {
      setError('Please enter a valid amount greater than 0.')
      setBusy(false)
      return
    }

    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setError('Session expired. Please sign in again.')
      setBusy(false)
      return
    }

    const { error: insertError } = await supabase.from('deposit_requests').insert({
      investor_id: user.id,
      asset_code: assetCode,
      amount: Number(amount),
      reference: reference.trim(),
    })

    if (insertError) {
      setError(insertError.message)
    } else {
      setMessage('Deposit request submitted. It will be reviewed by an administrator.')
      setAmount('')
      setReference('')
      const { data } = await supabase
        .from('deposit_requests')
        .select('id, asset_code, amount, reference, status, admin_note, created_at, processed_at')
        .eq('investor_id', user.id)
        .order('created_at', { ascending: false })
      setDeposits((data as Deposit[]) || [])
    }
    setBusy(false)
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#071426] p-8 text-white">
        Loading your deposits...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#071426] px-5 py-6 text-white">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-center justify-between gap-4 mb-8">
          <div>
            <h1 className="text-2xl font-bold text-[#d4b46a]">Deposit Funds</h1>
            <p className="text-slate-300">
              Submit a deposit request for admin approval.
            </p>
          </div>
        </header>

        {error && <p className="mb-4 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}
        {message && <p className="mb-4 rounded-lg bg-emerald-950/50 p-3 text-emerald-300">{message}</p>}

        <section className="mb-8 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
          <h2 className="text-lg font-semibold text-[#d4b46a] mb-4">New Deposit Request</h2>
          <form onSubmit={submitDeposit} className="grid gap-4 md:grid-cols-3">
            <select
              className="rounded-lg border border-slate-600 bg-[#071426] p-3 text-white"
              value={assetCode}
              onChange={(e) => setAssetCode(e.target.value)}
            >
              {ASSETS.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name} ({a.code})
                </option>
              ))}
            </select>
            <input
              className="rounded-lg border border-slate-600 bg-[#071426] p-3 text-white"
              type="number"
              min="0.000001"
              step="any"
              placeholder="Amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
            <input
              className="rounded-lg border border-slate-600 bg-[#071426] p-3 text-white"
              placeholder="Reference / transaction ID"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              required
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-[#d4b46a] px-5 py-3 font-semibold text-[#071426] disabled:opacity-50 md:col-span-3"
            >
              {busy ? 'Submitting...' : 'Submit Deposit Request'}
            </button>
          </form>
        </section>

        <h2 className="text-lg font-semibold">Deposit History</h2>
        {deposits.length === 0 ? (
          <p className="mt-3 text-slate-400">No deposit requests yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="text-slate-400">
                <tr>
                  <th className="p-2">Date</th>
                  <th className="p-2">Asset</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Reference</th>
                  <th className="p-2">Status</th>
                  <th className="p-2">Admin Note</th>
                </tr>
              </thead>
              <tbody>
                {deposits.map((d) => (
                  <tr key={d.id} className="border-t border-slate-700">
                    <td className="p-2 text-slate-300">{day(d.created_at)}</td>
                    <td className="p-2">{d.asset_code}</td>
                    <td className="p-2 tabular-nums">{show(Number(d.amount), d.asset_code)}</td>
                    <td className="p-2 text-slate-300">{d.reference}</td>
                    <td className="p-2 capitalize">{d.status}</td>
                    <td className="p-2 text-slate-400">{d.admin_note || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </main>
  )
}
