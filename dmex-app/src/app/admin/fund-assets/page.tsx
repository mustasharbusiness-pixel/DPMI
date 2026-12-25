'use client'

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Asset = { code: string; name: string; unit: string }
type Operation = { id: string; operation_number: number; title: string; status: string }
type LedgerEntry = {
  id: string
  asset_code: string
  amount: number
  entry_type: string
  direction: 'increase' | 'decrease'
  operation_id: string | null
  description: string | null
  reference_number: string | null
  created_at: string
}

const field = 'w-full rounded-lg border border-slate-600 bg-[#071426] p-3 text-white'
const btn = 'rounded-lg bg-[#d4b46a] px-4 py-3 font-semibold text-[#071426] disabled:opacity-50'
const panel = 'rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-5'

export default function AdminFundAssetsPage() {
  const router = useRouter()
  const [assets, setAssets] = useState<Asset[]>([])
  const [operations, setOperations] = useState<Operation[]>([])
  const [entries, setEntries] = useState<LedgerEntry[]>([])
  const [kind, setKind] = useState<'receipt' | 'payment' | 'return'>('receipt')
  const [assetCode, setAssetCode] = useState('USD')
  const [amount, setAmount] = useState('')
  const [entryType, setEntryType] = useState<'withdrawal' | 'operation' | 'expense'>('withdrawal')
  const [operationId, setOperationId] = useState('')
  const [description, setDescription] = useState('')
  const [reference, setReference] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const refresh = useCallback(async () => {
    const [a, o] = await Promise.all([
      supabase.from('assets').select('code,name,unit').order('code'),
      supabase.from('operations').select('id,operation_number,title,status').order('created_at', { ascending: false }),
    ])
    if (a.error || o.error) throw new Error(a.error?.message || o.error?.message)
    const allEntries: LedgerEntry[] = []
    const pageSize = 1000
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase
        .from('fund_asset_ledger')
        .select('id,asset_code,amount,entry_type,direction,operation_id,description,reference_number,created_at')
        .order('created_at', { ascending: false })
        .range(offset, offset + pageSize - 1)
      if (error) throw error
      allEntries.push(...((data || []) as LedgerEntry[]))
      if (!data || data.length < pageSize) break
    }
    setAssets(a.data || [])
    setOperations((o.data || []) as Operation[])
    setEntries(allEntries)
    if (a.data?.length && !a.data.some(x => x.code === assetCode)) setAssetCode(a.data[0].code)
  }, [assetCode])

  useEffect(() => {
    let active = true
    async function init() {
      const { data: { user } } = await supabase.auth.getUser()
      if (!active) return
      if (!user) return router.replace('/')
      const { data: profile } = await supabase.from('profiles').select('role,is_active').eq('id', user.id).single()
      if (!active) return
      if (profile?.role !== 'admin' || profile.is_active !== true) return router.replace('/')
      try { await refresh() } catch (e) { if (active) setError(e instanceof Error ? e.message : 'Loading failed') }
      if (active) setLoading(false)
    }
    void init()
    return () => { active = false }
  }, [router, refresh])

  const balances = useMemo(() => {
    const map = new Map<string, number>()
    for (const row of entries) map.set(row.asset_code, (map.get(row.asset_code) || 0) + (row.direction === 'increase' ? Number(row.amount) : -Number(row.amount)))
    return assets.map(a => ({ ...a, balance: map.get(a.code) || 0 }))
  }, [assets, entries])

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true); setError(''); setMessage('')
    try {
      const value = Number(amount)
      if (!Number.isFinite(value) || value <= 0) throw new Error('Enter an amount greater than zero.')
      if (!description.trim()) throw new Error('Description is required.')
      let result
      if (kind === 'receipt') {
        result = await supabase.rpc('record_fund_receipt', {
          p_asset_code: assetCode, p_amount: value, p_description: description.trim(), p_reference_number: reference.trim() || null,
        })
      } else if (kind === 'payment') {
        result = await supabase.rpc('record_fund_payment', {
          p_asset_code: assetCode, p_amount: value, p_entry_type: entryType, p_description: description.trim(),
          p_reference_number: reference.trim() || null, p_operation_id: entryType === 'operation' ? operationId || null : null,
        })
      } else {
        result = await supabase.rpc('record_operation_return', {
          p_operation_id: operationId, p_asset_code: assetCode, p_amount: value, p_description: description.trim(),
          p_reference_number: reference.trim() || null,
        })
      }
      if (result.error) throw result.error
      setMessage('Fund ledger entry recorded.')
      setAmount(''); setDescription(''); setReference('')
      await refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to record entry.')
    } finally { setBusy(false) }
  }

  if (loading) return <main className="min-h-screen bg-[#071426] p-8 text-white">Loading fund ledger...</main>

  const eligibleOperations = operations.filter(o => kind === 'return' ? ['active','closing','closed'].includes(o.status) : o.status === 'active')

  return (
    <main className="min-h-screen bg-[#071426] p-5 text-white md:p-9">
      <div className="mx-auto max-w-7xl">
        <button onClick={() => router.push('/admin')} className="mb-6 text-sm text-[#d4b46a]">&lt;- Admin dashboard</button>
        <h1 className="text-3xl font-bold text-[#d4b46a]">Fund Management</h1>
        <p className="mt-2 text-slate-400">Record fund receipts, payments, operation transfers and returned assets.</p>
        {error && <p className="mt-5 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}
        {message && <p className="mt-5 rounded-lg bg-emerald-950/50 p-3 text-emerald-300">{message}</p>}

        <section className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {balances.map(a => <div key={a.code} className={panel}>
            <p className="text-sm text-slate-400">{a.name} ({a.code})</p>
            <p className="mt-2 text-2xl font-bold text-[#d4b46a]">{a.balance.toLocaleString(undefined, { maximumFractionDigits: 6 })}</p>
            <p className="text-xs text-slate-500">{a.unit}</p>
          </div>)}
        </section>

        <section className={panel + ' mt-7'}>
          <h2 className="text-xl font-semibold text-[#d4b46a]">New ledger entry</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {(['receipt','payment','return'] as const).map(v => <button key={v} type="button" onClick={() => { setKind(v); setOperationId('') }} className={kind === v ? btn : 'rounded-lg border border-slate-600 px-4 py-3 text-slate-300'}>{v === 'receipt' ? 'Fund receipt' : v === 'payment' ? 'Fund payment / transfer' : 'Operation return'}</button>)}
          </div>
          <form onSubmit={submit} className="mt-5 grid gap-3 md:grid-cols-2">
            <select className={field} value={assetCode} onChange={e => setAssetCode(e.target.value)} required>
              {assets.map(a => <option key={a.code} value={a.code}>{a.name} ({a.code})</option>)}
            </select>
            <input className={field} type="number" min="0.000001" step="any" placeholder="Amount" value={amount} onChange={e => setAmount(e.target.value)} required />
            {kind === 'payment' && <select className={field} value={entryType} onChange={e => setEntryType(e.target.value as typeof entryType)}>
              <option value="withdrawal">General withdrawal</option><option value="expense">Fund expense</option><option value="operation">Transfer to operation</option>
            </select>}
            {(kind === 'return' || (kind === 'payment' && entryType === 'operation')) && <select className={field} value={operationId} onChange={e => setOperationId(e.target.value)} required>
              <option value="">Select operation</option>{eligibleOperations.map(o => <option key={o.id} value={o.id}>#{o.operation_number} - {o.title} ({o.status})</option>)}
            </select>}
            <input className={field} placeholder="Description" value={description} onChange={e => setDescription(e.target.value)} required />
            <input className={field} placeholder="Reference number (optional)" value={reference} onChange={e => setReference(e.target.value)} />
            <button className={btn + ' md:col-span-2'} disabled={busy || !assets.length || ((kind === 'return' || (kind === 'payment' && entryType === 'operation')) && !operationId)}>{busy ? 'Saving...' : 'Record ledger entry'}</button>
          </form>
          <p className="mt-3 text-xs text-amber-300">Entries are permanent accounting records. Verify asset, amount and reference before submitting.</p>
        </section>

        <section className={panel + ' mt-7'}>
          <h2 className="text-xl font-semibold text-[#d4b46a]">Recent fund ledger entries</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="text-slate-400"><tr><th className="p-3">Date</th><th className="p-3">Asset</th><th className="p-3">Type</th><th className="p-3">Direction</th><th className="p-3">Amount</th><th className="p-3">Description</th><th className="p-3">Reference</th></tr></thead>
              <tbody>{entries.map(x => <tr key={x.id} className="border-t border-slate-700">
                <td className="p-3 whitespace-nowrap">{new Date(x.created_at).toLocaleString()}</td><td className="p-3">{x.asset_code}</td><td className="p-3">{x.entry_type}</td><td className="p-3">{x.direction}</td><td className="p-3">{Number(x.amount).toLocaleString()}</td><td className="p-3">{x.description || '—'}</td><td className="p-3">{x.reference_number || '—'}</td>
              </tr>)}</tbody>
            </table>
            {!entries.length && <p className="p-4 text-slate-400">No ledger entries recorded.</p>}
          </div>
        </section>
      </div>
    </main>
  )
}
