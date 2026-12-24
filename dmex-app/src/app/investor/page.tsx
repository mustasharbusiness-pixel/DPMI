'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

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
type Pending = { asset_code: string; amount: number; request_type: string; status?: string }
type Withdrawal = {
  id: string
  asset_code: string
  amount: number
  request_type: string
  status: string
  created_at: string
  investor_note: string | null
}
type OperationHistory = {
  id: string
  operation_number: number
  title: string
  operation_type: string
  status: string
  started_at: string | null
  closed_at?: string | null
}

const ASSETS = [
  { code: 'XAU', name: 'Gold', unit: 'g', digits: 3 },
  { code: 'XAG', name: 'Silver', unit: 'kg', digits: 3 },
  { code: 'USD', name: 'US dollar', unit: 'USD', digits: 2 },
  { code: 'IQD', name: 'Iraqi dinar', unit: 'IQD', digits: 0 },
]

const day = (value: string | Date) =>
  new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Baghdad' })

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

export default function InvestorPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [entries, setEntries] = useState<Entry[]>([])
  const [pending, setPending] = useState<Pending[]>([])
  const [withdrawals, setWithdrawals] = useState<Withdrawal[]>([])
  const [operationHistory, setOperationHistory] = useState<OperationHistory[]>([])
  const [withdrawAsset, setWithdrawAsset] = useState('USD')
  const [withdrawType, setWithdrawType] = useState('profit')
  const [withdrawAmount, setWithdrawAmount] = useState('')
  const [withdrawNote, setWithdrawNote] = useState('')
  const [withdrawBusy, setWithdrawBusy] = useState(false)
  const [withdrawMessage, setWithdrawMessage] = useState('')
  const [date, setDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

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

      setDate(day(new Date()))

      const profile = await supabase.from('profiles').select('full_name').eq('id', user.id).single()

      if (!active) return

      const rows: Entry[] = []
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase
          .from('investor_asset_ledger')
          .select('id, asset_code, amount, entry_type, direction, balance_category, description, created_at')
          .eq('investor_id', user.id)
          .order('created_at', { ascending: false })
          .order('id')
          .range(from, from + 999)
        if (error) {
          setError('Could not load your account. Refresh the page to try again.')
          return setLoading(false)
        }
        rows.push(...(data as Entry[]))
        if (data.length < 1000) break
      }

      const snapshots = await supabase
        .from('operation_balance_snapshots')
        .select('operation_id')
        .eq('investor_id', user.id)
      let relatedOperations: OperationHistory[] = []
      if (!snapshots.error && snapshots.data?.length) {
        const ids = [...new Set(snapshots.data.map((row) => row.operation_id))]
        const history = await supabase
          .from('operations')
          .select('id,operation_number,title,operation_type,status,started_at')
          .in('id', ids)
          .order('created_at', { ascending: false })
        if (!history.error) relatedOperations = (history.data || []) as OperationHistory[]
      }

      const requests = await supabase
        .from('withdrawal_requests')
        .select('id, asset_code, amount, request_type, status, created_at, investor_note')
        .eq('investor_id', user.id)
        .order('created_at', { ascending: false })

      if (!active) return
      if (profile.error || requests.error) {
        setError('Could not load your account. Refresh the page to try again.')
      }
      setName(profile.data?.full_name || user.email || '')
      setEntries(rows)
      setPending(((requests.data || []) as Withdrawal[]).filter((r) => ['pending', 'approved'].includes(r.status)))
      setWithdrawals((requests.data as Withdrawal[]) || [])
      setOperationHistory(relatedOperations)
      setLoading(false)
    }

    void load()

    return () => {
      active = false
    }
  }, [router])

  const reserved = (code: string, type: string) =>
    pending
      .filter((p) => p.asset_code === code && p.request_type === type)
      .reduce((s, p) => s + Number(p.amount), 0)

  function saveReport() {
    if (!date) return
    const upTo = entries.filter((e) => day(e.created_at) <= date)
    const rows = [
      ['DMEX daily report', date],
      ['Investor', name],
      [],
      ['Balance at end of day', 'Amount', 'Unit'],
      ...ASSETS.map((a) => [a.name + ' capital', total(upTo, a.code, 'capital'), a.unit]),
      ['Profit', total(upTo, 'USD', 'profit'), 'USD'],
      [],
      ['Transactions this day', 'Asset', 'Category', 'Amount', 'Note'],
      ...upTo
        .filter((e) => day(e.created_at) === date)
        .map((e) => [
          e.entry_type,
          e.asset_code,
          e.balance_category,
          (e.direction === 'increase' ? 1 : -1) * Number(e.amount),
          e.description || '',
        ]),
    ]
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `dmex-report-${date}.csv`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function submitWithdrawal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setWithdrawBusy(true)
    setWithdrawMessage('')
    setError('')
    const code = withdrawType === 'profit' ? 'USD' : withdrawAsset
    const { error } = await supabase.rpc('submit_withdrawal_request', {
      p_asset_code: code,
      p_amount: Number(withdrawAmount),
      p_request_type: withdrawType,
      p_investor_note: withdrawNote || null,
    })
    if (error) {
      setError(error.message)
    } else {
      setWithdrawMessage('Withdrawal request submitted. The amount is reserved while it is pending or approved.')
      setWithdrawAmount('')
      setWithdrawNote('')
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (user) {
        const { data } = await supabase
          .from('withdrawal_requests')
          .select('id,asset_code,amount,request_type,status,created_at,investor_note')
          .eq('investor_id', user.id)
          .order('created_at', { ascending: false })
        setWithdrawals((data as Withdrawal[]) || [])
        setPending(((data || []) as Withdrawal[]).filter((r) => ['pending', 'approved'].includes(r.status)))
      }
    }
    setWithdrawBusy(false)
  }

  async function logout() {
    await supabase.auth.signOut()
    router.replace('/')
  }

  if (loading) {
    return <main className="min-h-screen bg-[#071426] p-8 text-white">Loading your account...</main>
  }

  const profit = total(entries, 'USD', 'profit')

  return (
    <main className="min-h-screen bg-[#071426] px-5 py-6 text-white">
      <div className="mx-auto max-w-2xl">
        <header className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-[#d4b46a]">DMEX</h1>
            <p className="text-slate-300">{name}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.push('/investor/deposit')}
              className="rounded-lg border border-[#c5a45e]/40 px-4 py-2 text-sm text-[#d4b46a] hover:bg-[#10243b]"
            >
              Deposit
            </button>
            <button onClick={logout} className="rounded-lg border border-slate-600 px-4 py-2 text-sm">
              Sign out
            </button>
          </div>
        </header>

        {error ? <p className="mt-8 rounded-lg bg-red-950/60 p-4 text-red-300">{error}</p> : null}

        <>
          <section className="mt-8 border-y border-[#c5a45e]/40 py-6">
            <h2 className="text-slate-400">Your profit</h2>
            <p className="mt-1 text-4xl font-bold tabular-nums text-[#d4b46a]">{show(profit, 'USD')} USD</p>
            {reserved('USD', 'profit') > 0 && (
              <p className="mt-2 text-sm text-slate-400">
                {show(reserved('USD', 'profit'), 'USD')} USD is reserved for withdrawal
              </p>
            )}
          </section>

          <h2 className="mt-8 text-lg font-semibold">Your capital</h2>
          <ul className="divide-y divide-slate-700">
            {ASSETS.map((a) => (
              <li key={a.code} className="flex items-baseline justify-between py-4">
                <span>{a.name}</span>
                <span className="text-right">
                  <span className="text-xl font-semibold tabular-nums">
                    {show(total(entries, a.code, 'capital'), a.code)} {a.unit}
                  </span>
                  {reserved(a.code, 'capital') > 0 && (
                    <span className="block text-sm text-slate-400">
                      {show(reserved(a.code, 'capital'), a.code)} reserved
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          <section className="mt-9">
            <h2 className="text-lg font-semibold">Operation history</h2>
            {operationHistory.length ? (
              <ul className="mt-3 divide-y divide-slate-700">
                {operationHistory.map((op) => (
                  <li key={op.id} className="py-3">
                    <div className="flex flex-wrap justify-between gap-2">
                      <span className="font-medium">
                        #{op.operation_number} - {op.title}
                      </span>
                      <span className="text-sm capitalize text-slate-400">{op.status}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-400">
                      {op.operation_type.replaceAll('_', ' ')}
                      {op.started_at ? ` - Started ${day(op.started_at)}` : ''}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-400">
                Operations in which your balance was eligible will appear here.
              </p>
            )}
          </section>

          <section className="mt-9 rounded-xl border border-[#c5a45e]/30 bg-[#10243b] p-5">
            <h2 className="text-lg font-semibold text-[#d4b46a]">Request a withdrawal</h2>
            <form onSubmit={submitWithdrawal} className="mt-4 grid gap-3">
              <select
                className="rounded-lg border border-slate-600 bg-[#071426] p-3"
                value={withdrawType}
                onChange={(e) => {
                  setWithdrawType(e.target.value)
                  if (e.target.value === 'profit') setWithdrawAsset('USD')
                }}
              >
                <option value="profit">Profit withdrawal (USD)</option>
                <option value="capital">Capital withdrawal</option>
              </select>
              {withdrawType === 'capital' && (
                <select
                  className="rounded-lg border border-slate-600 bg-[#071426] p-3"
                  value={withdrawAsset}
                  onChange={(e) => setWithdrawAsset(e.target.value)}
                >
                  {ASSETS.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.name} ({a.code})
                    </option>
                  ))}
                </select>
              )}
              <input
                className="rounded-lg border border-slate-600 bg-[#071426] p-3"
                type="number"
                min="0.000001"
                step="any"
                required
                placeholder="Amount"
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
              />
              <input
                className="rounded-lg border border-slate-600 bg-[#071426] p-3"
                placeholder="Note (optional)"
                value={withdrawNote}
                onChange={(e) => setWithdrawNote(e.target.value)}
              />
              <button disabled={withdrawBusy} className="rounded-lg bg-[#d4b46a] p-3 font-semibold text-[#071426] disabled:opacity-50">
                {withdrawBusy ? 'Submitting...' : 'Submit withdrawal request'}
              </button>
            </form>
            {withdrawMessage && <p className="mt-3 text-sm text-green-400">{withdrawMessage}</p>}
            <h3 className="mt-6 font-semibold">Withdrawal requests</h3>
            {withdrawals.length ? (
              <ul className="mt-2 divide-y divide-slate-700">
                {withdrawals.map((w) => (
                  <li key={w.id} className="flex justify-between gap-3 py-3 text-sm">
                    <span>
                      <span className="block capitalize">
                        {w.request_type} - {w.status}
                      </span>
                      <span className="text-slate-400">{day(w.created_at)}</span>
                    </span>
                    <span className="tabular-nums">
                      {show(Number(w.amount), w.asset_code)} {w.asset_code}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-slate-400">No withdrawal requests.</p>
            )}
          </section>

          <h2 className="mt-8 text-lg font-semibold">Daily report</h2>
          <div className="mt-3 flex gap-3">
            <input
              type="date"
              aria-label="Report date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-slate-600 bg-[#10243b] p-3 [color-scheme:dark]"
            />
            <button onClick={saveReport} className="rounded-lg bg-[#c5a45e] px-5 font-semibold text-[#071426]">
              Save report
            </button>
          </div>

          <h2 className="mt-8 text-lg font-semibold">History</h2>
          {entries.length === 0 ? (
            <p className="mt-3 text-slate-400">
              No transactions yet. Your deposits will appear here once the administrator confirms them.
            </p>
          ) : (
            <ul className="divide-y divide-slate-700">
              {entries.slice(0, 50).map((e) => (
                <li key={e.id} className="flex justify-between gap-4 py-3">
                  <span>
                    <span className="block capitalize">{e.entry_type}</span>
                    <span className="text-sm text-slate-400">{day(e.created_at)}</span>
                  </span>
                  <span className={`tabular-nums ${e.direction === 'increase' ? 'text-green-400' : 'text-red-400'}`}>
                    {e.direction === 'increase' ? '+' : '-'}
                    {show(Number(e.amount), e.asset_code)} {e.asset_code}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      </div>
    </main>
  )
}
