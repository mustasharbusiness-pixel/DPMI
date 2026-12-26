'use client'

import { Suspense, useEffect, useMemo, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Investor = {
  id: string
  full_name: string | null
  role: string
  is_active: boolean
  created_at: string
}

type Entry = {
  id: string
  asset_code: string
  amount: number
  entry_type: string
  direction: string
  balance_category: string
  description: string | null
  created_at: string
}

type Withdrawal = {
  id: string
  asset_code: string
  amount: number
  request_type: string
  status: string
  created_at: string
}

const ASSETS = [
  { code: 'XAU', name: 'Gold', unit: 'g', digits: 3 },
  { code: 'XAG', name: 'Silver', unit: 'kg', digits: 3 },
  { code: 'USD', name: 'US Dollar', unit: 'USD', digits: 2 },
  { code: 'IQD', name: 'Iraqi Dinar', unit: 'IQD', digits: 0 },
] as const

const show = (value: number, code: string) =>
  value.toLocaleString('en-US', {
    maximumFractionDigits: ASSETS.find((a) => a.code === code)?.digits ?? 2,
  })

const total = (rows: Entry[], code: string, category: string) =>
  Number(
    rows
      .filter((r) => r.asset_code === code && r.balance_category === category)
      .reduce((s, r) => s + (r.direction === 'increase' ? 1 : -1) * Number(r.amount), 0)
      .toFixed(8),
  )

const day = (value: string) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' })

function InvestorProfileContent() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string

  const [investor, setInvestor] = useState<Investor | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [capitalAsset, setCapitalAsset] = useState<string>('XAU')
  const [capitalAmount, setCapitalAmount] = useState('')
  const [capitalNote, setCapitalNote] = useState('')
  const [capitalBusy, setCapitalBusy] = useState(false)
  const [capitalMessage, setCapitalMessage] = useState('')
  const [capitalError, setCapitalError] = useState('')

  async function reloadLedger() {
    const rows: Entry[] = []
    for (let from = 0; ; from += 1000) {
      const { data: ledger, error: ledgerError } = await supabase
        .from('investor_asset_ledger')
        .select('id, asset_code, amount, entry_type, direction, balance_category, description, created_at')
        .eq('investor_id', id)
        .order('created_at', { ascending: false })
        .order('id')
        .range(from, from + 999)
      if (ledgerError) break
      rows.push(...((ledger || []) as Entry[]))
      if (!ledger || ledger.length < 1000) break
    }
    setEntries(rows)
  }

  async function addCapital(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setCapitalBusy(true)
    setCapitalError('')
    setCapitalMessage('')
    const { error: rpcError } = await supabase.rpc('admin_add_investor_capital', {
      p_investor_id: id,
      p_asset_code: capitalAsset,
      p_amount: Number(capitalAmount),
      p_description: capitalNote || null,
    })
    if (rpcError) {
      setCapitalError(rpcError.message)
    } else {
      setCapitalMessage('Capital added to investor account.')
      setCapitalAmount('')
      setCapitalNote('')
      await reloadLedger()
    }
    setCapitalBusy(false)
  }

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser()

        if (!user) {
          router.replace('/')
          return
        }

        const { data: admin, error: adminError } = await supabase
          .from('profiles')
          .select('role, is_active')
          .eq('id', user.id)
          .single()

        if (adminError || admin?.role !== 'admin' || admin?.is_active !== true) {
          router.replace('/')
          return
        }

        const { data, error: profileError } = await supabase
          .from('profiles')
          .select('id, full_name, role, is_active, created_at')
          .eq('id', id)
          .eq('role', 'investor')
          .single()

        if (cancelled) return

        if (profileError || !data) {
          setError(profileError?.message || 'Investor not found.')
          setLoading(false)
          return
        }

        setInvestor(data)

        const rows: Entry[] = []
        for (let from = 0; ; from += 1000) {
          const { data: ledger, error: ledgerError } = await supabase
            .from('investor_asset_ledger')
            .select('id, asset_code, amount, entry_type, direction, balance_category, description, created_at')
            .eq('investor_id', id)
            .order('created_at', { ascending: false })
            .order('id')
            .range(from, from + 999)

          if (ledgerError) {
            setError(ledgerError.message)
            break
          }
          rows.push(...((ledger || []) as Entry[]))
          if (!ledger || ledger.length < 1000) break
        }
        if (!cancelled) setEntries(rows)

        const { data: requestRows, error: reqError } = await supabase
          .from('withdrawal_requests')
          .select('id, asset_code, amount, request_type, status, created_at')
          .eq('investor_id', id)
          .order('created_at', { ascending: false })
          .limit(20)

        if (!cancelled) {
          if (reqError) setError((prev) => prev || reqError.message)
          setWithdrawals((requestRows as Withdrawal[]) || [])
        }
      } catch {
        if (!cancelled) setError('Unable to load investor profile.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    if (id) loadProfile()

    return () => {
      cancelled = true
    }
  }, [id, router])

  const profit = useMemo(() => total(entries, 'USD', 'profit'), [entries])

  if (loading) {
    return <main className="min-h-screen bg-[#071426] p-10 text-white">Loading investor...</main>
  }

  if (error && !investor) {
    return (
      <main className="min-h-screen bg-[#071426] p-10 text-white">
        <p className="text-red-400">{error || 'Investor not found.'}</p>
        <button onClick={() => router.push('/admin/investors')} className="mt-5 text-[#d4b46a]">
          Back to Investors
        </button>
      </main>
    )
  }

  if (!investor) return null

  return (
    <main className="min-h-screen bg-[#071426] p-6 text-white md:p-10">
      <button onClick={() => router.push('/admin/investors')} className="mb-8 text-[#d4b46a]">
        &lt;- Back to Investors
      </button>

      <h1 className="text-3xl font-bold text-[#d4b46a]">Investor Profile</h1>

      {error && <p className="mt-4 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}

      <section className="mt-8 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-semibold">{investor.full_name || 'Unnamed Investor'}</h2>
            <p className="mt-2 text-sm text-slate-400">Investor ID: {investor.id}</p>
            <p className="mt-1 text-slate-400">
              Registered: {new Date(investor.created_at).toLocaleDateString()}
            </p>
          </div>

          <span
            className={`rounded-full px-3 py-1 text-sm ${
              investor.is_active ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
            }`}
          >
            {investor.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>
      </section>

      <section className="mt-8 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
        <h2 className="text-lg font-semibold text-[#d4b46a]">Profit balance</h2>
        <p className="mt-2 text-3xl font-bold tabular-nums text-[#d4b46a]">
          {show(profit, 'USD')} USD
        </p>
      </section>

      <h2 className="mt-10 text-xl font-semibold text-[#d4b46a]">Capital balances</h2>
      <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {ASSETS.map((asset) => (
          <section
            key={asset.code}
            className="rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6"
          >
            <p className="text-slate-400">{asset.name}</p>
            <p className="mt-3 text-2xl font-bold text-[#d4b46a]">
              {show(total(entries, asset.code, 'capital'), asset.code)}
            </p>
            <p className="mt-1 text-sm text-slate-500">{asset.unit}</p>
          </section>
        ))}
      </div>

      <section className="mt-8 rounded-xl border border-[#c5a45e]/30 bg-[#10243b] p-6">
        <h2 className="text-xl font-semibold text-[#d4b46a]">Add capital</h2>
        <p className="mt-1 text-sm text-slate-400">
          Credits this investor&apos;s capital balance directly. Use this for initial funding or corrections;
          investor-submitted deposits still go through the deposit requests queue.
        </p>
        <form onSubmit={addCapital} className="mt-4 grid gap-3 sm:grid-cols-2">
          <select
            className="rounded-lg border border-slate-600 bg-[#071426] p-3"
            value={capitalAsset}
            onChange={(e) => setCapitalAsset(e.target.value)}
          >
            {ASSETS.map((a) => (
              <option key={a.code} value={a.code}>
                {a.name} ({a.code})
              </option>
            ))}
          </select>
          <input
            className="rounded-lg border border-slate-600 bg-[#071426] p-3"
            type="number"
            min="0.000001"
            step="any"
            required
            placeholder="Amount"
            value={capitalAmount}
            onChange={(e) => setCapitalAmount(e.target.value)}
          />
          <input
            className="rounded-lg border border-slate-600 bg-[#071426] p-3 sm:col-span-2"
            placeholder="Note (optional)"
            value={capitalNote}
            onChange={(e) => setCapitalNote(e.target.value)}
          />
          <button
            disabled={capitalBusy}
            className="rounded-lg bg-[#d4b46a] p-3 font-semibold text-[#071426] disabled:opacity-50 sm:col-span-2"
          >
            {capitalBusy ? 'Adding...' : 'Add capital'}
          </button>
        </form>
        {capitalError && <p className="mt-3 text-sm text-red-400">{capitalError}</p>}
        {capitalMessage && <p className="mt-3 text-sm text-green-400">{capitalMessage}</p>}
      </section>

      <section className="mt-10 rounded-xl border border-slate-700 bg-[#10243b] p-6">
        <h2 className="text-xl font-semibold text-[#d4b46a]">Recent transactions</h2>
        {entries.length === 0 ? (
          <p className="mt-4 text-slate-400">No ledger entries recorded for this investor.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[700px] text-left text-sm">
              <thead className="text-slate-400">
                <tr>
                  <th className="p-2">Date</th>
                  <th className="p-2">Type</th>
                  <th className="p-2">Asset</th>
                  <th className="p-2">Category</th>
                  <th className="p-2">Amount</th>
                  <th className="p-2">Note</th>
                </tr>
              </thead>
              <tbody>
                {entries.slice(0, 30).map((e) => (
                  <tr key={e.id} className="border-t border-slate-700">
                    <td className="p-2 text-slate-300">{day(e.created_at)}</td>
                    <td className="p-2 capitalize">{e.entry_type}</td>
                    <td className="p-2">{e.asset_code}</td>
                    <td className="p-2 capitalize">{e.balance_category}</td>
                    <td className={`p-2 tabular-nums ${e.direction === 'increase' ? 'text-green-400' : 'text-red-400'}`}>
                      {e.direction === 'increase' ? '+' : '-'}
                      {show(Number(e.amount), e.asset_code)}
                    </td>
                    <td className="p-2 text-slate-400">{e.description || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="mt-8 rounded-xl border border-slate-700 bg-[#10243b] p-6">
        <h2 className="text-xl font-semibold text-[#d4b46a]">Withdrawal requests</h2>
        {withdrawals.length === 0 ? (
          <p className="mt-4 text-slate-400">No withdrawal requests.</p>
        ) : (
          <ul className="mt-4 divide-y divide-slate-700">
            {withdrawals.map((w) => (
              <li key={w.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                <span>
                  <span className="block capitalize">{w.request_type} - {w.status}</span>
                  <span className="text-slate-400">{day(w.created_at)}</span>
                </span>
                <span className="tabular-nums">
                  {show(Number(w.amount), w.asset_code)} {w.asset_code}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  )
}

export default function InvestorProfilePage() {
  return (
    <Suspense
      fallback={<main className="min-h-screen bg-[#071426] p-10 text-white">Loading investor profile...</main>}
    >
      <InvestorProfileContent />
    </Suspense>
  )
}
