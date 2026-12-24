'use client'

import { FormEvent, useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Asset = { code: string; name: string; unit: string; is_active: boolean }
type Operation = {
  id: string
  operation_number: number
  operation_type: string
  title: string
  description: string | null
  status: string
  started_at: string | null
  created_at: string
}
type OperationAsset = {
  id: string
  asset_code: string
  quantity_used: number
  unit_price_usd: number | null
  valuation_basis: string | null
}
type Expense = { id: string; description: string; amount: number; asset_code: string; amount_usd: number | null }
type Allocation = {
  id: string
  investor_id: string
  eligible_asset_code: string
  eligible_balance: number
  profit_usd: number
  approved: boolean
}

const panel = 'rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-5'
const field = 'w-full rounded-lg border border-slate-600 bg-[#071426] p-3 text-white'
const btn = 'rounded-lg bg-[#d4b46a] px-4 py-3 font-semibold text-[#071426] disabled:opacity-50'
const types = [
  ['local_sell_comex_hedge', 'Local sale + COMEX hedge'],
  ['local_buy_comex_sell_or_hedge', 'Local purchase + COMEX hedge'],
  ['jewelry_purchase_manufacture', 'Jewelry purchase / manufacture'],
  ['bank_hedging', 'Bank hedging'],
] as const

export default function AdminOperationsPage() {
  const router = useRouter()
  const [assets, setAssets] = useState<Asset[]>([])
  const [operations, setOperations] = useState<Operation[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [operationAsset, setOperationAsset] = useState<OperationAsset | null>(null)
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [allocations, setAllocations] = useState<Allocation[]>([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [operationType, setOperationType] = useState<string>(types[0][0])
  const [assetCode, setAssetCode] = useState('XAU')
  const [quantity, setQuantity] = useState('')
  const [unitPrice, setUnitPrice] = useState('')
  const [valuationBasis, setValuationBasis] = useState('admin_recorded')
  const [expenseDescription, setExpenseDescription] = useState('')
  const [expenseAmount, setExpenseAmount] = useState('')
  const [expenseAsset, setExpenseAsset] = useState('USD')
  const [expenseUsd, setExpenseUsd] = useState('')
  const [grossProfit, setGrossProfit] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const selected = useMemo(() => operations.find((o) => o.id === selectedId) || null, [operations, selectedId])
  const activeAssets = assets.filter((a) => a.is_active)

  async function refreshList() {
    const [a, o] = await Promise.all([
      supabase.from('assets').select('code,name,unit,is_active').eq('is_active', true).order('code'),
      supabase
        .from('operations')
        .select('id,operation_number,operation_type,title,description,status,started_at,created_at')
        .order('created_at', { ascending: false }),
    ])
    if (a.error || o.error) throw new Error(a.error?.message || o.error?.message)
    setAssets(a.data || [])
    setOperations((o.data as Operation[]) || [])
    const codes = (a.data || []).map((x) => x.code)
    if (codes.length && !codes.includes(assetCode)) setAssetCode(codes[0])
    if (codes.length && !codes.includes(expenseAsset)) setExpenseAsset(codes.includes('USD') ? 'USD' : codes[0])
  }

  async function loadSelected(id: string) {
    if (!id) return
    const [oa, ex, al] = await Promise.all([
      supabase
        .from('operation_assets')
        .select('id,asset_code,quantity_used,unit_price_usd,valuation_basis')
        .eq('operation_id', id)
        .maybeSingle(),
      supabase
        .from('operation_expenses')
        .select('id,description,amount,asset_code,amount_usd')
        .eq('operation_id', id)
        .order('created_at'),
      supabase
        .from('profit_allocations')
        .select('id,investor_id,eligible_asset_code,eligible_balance,profit_usd,approved')
        .eq('operation_id', id)
        .order('created_at'),
    ])
    if (oa.error || ex.error || al.error) throw new Error(oa.error?.message || ex.error?.message || al.error?.message)
    setOperationAsset((oa.data as OperationAsset | null) || null)
    setExpenses((ex.data as Expense[]) || [])
    setAllocations((al.data as Allocation[]) || [])
  }

  useEffect(() => {
    let active = true

    async function init() {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!active) return
      if (!user) return router.replace('/')
      const { data: profile } = await supabase.from('profiles').select('role,is_active').eq('id', user.id).single()
      if (!active) return
      if (profile?.role !== 'admin' || profile.is_active === false) return router.replace('/')
      try {
        await refreshList()
      } catch (e) {
        if (active) setError(e instanceof Error ? e.message : 'Loading failed')
      }
      if (active) setLoading(false)
    }

    void init()

    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router])

  useEffect(() => {
    let active = true

    async function initSelected() {
      if (!selectedId) return
      const [oa, ex, al] = await Promise.all([
        supabase
          .from('operation_assets')
          .select('id,asset_code,quantity_used,unit_price_usd,valuation_basis')
          .eq('operation_id', selectedId)
          .maybeSingle(),
        supabase
          .from('operation_expenses')
          .select('id,description,amount,asset_code,amount_usd')
          .eq('operation_id', selectedId)
          .order('created_at'),
        supabase
          .from('profit_allocations')
          .select('id,investor_id,eligible_asset_code,eligible_balance,profit_usd,approved')
          .eq('operation_id', selectedId)
          .order('created_at'),
      ])
      if (!active) return
      if (oa.error || ex.error || al.error) {
        setError(oa.error?.message || ex.error?.message || al.error?.message || 'Could not load operation')
        return
      }
      setOperationAsset((oa.data as OperationAsset | null) || null)
      setExpenses((ex.data as Expense[]) || [])
      setAllocations((al.data as Allocation[]) || [])
    }

    void initSelected()

    return () => {
      active = false
    }
  }, [selectedId])

  async function run(action: () => Promise<void>, success: string) {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
      setMessage(success)
      await refreshList()
      if (selectedId) await loadSelected(selectedId)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed')
    } finally {
      setBusy(false)
    }
  }

  async function createOperation(e: FormEvent) {
    e.preventDefault()
    await run(async () => {
      const { data, error } = await supabase
        .from('operations')
        .insert({
          operation_type: operationType,
          title: title.trim(),
          description: description.trim() || null,
          status: 'draft',
          created_by: (await supabase.auth.getUser()).data.user?.id,
        })
        .select('id')
        .single()
      if (error) throw error
      const { error: assetError } = await supabase.from('operation_assets').insert({
        operation_id: data.id,
        asset_code: assetCode,
        quantity_used: Number(quantity),
        unit_price_usd: unitPrice ? Number(unitPrice) : null,
        valuation_basis: valuationBasis,
      })
      if (assetError) {
        await supabase.from('operations').delete().eq('id', data.id)
        throw assetError
      }
      setSelectedId(data.id)
      setTitle('')
      setDescription('')
      setQuantity('')
      setUnitPrice('')
    }, 'Draft operation created.')
  }

  async function addExpense(e: FormEvent) {
    e.preventDefault()
    if (!selected) return
    await run(async () => {
      const { error } = await supabase.from('operation_expenses').insert({
        operation_id: selected.id,
        description: expenseDescription.trim(),
        amount: Number(expenseAmount),
        asset_code: expenseAsset,
        amount_usd: Number(expenseUsd),
      })
      if (error) throw error
      setExpenseDescription('')
      setExpenseAmount('')
      setExpenseUsd('')
    }, 'Expense recorded.')
  }

  async function startOperation() {
    if (!selected) return
    await run(async () => {
      const { error } = await supabase.rpc('start_operation', { p_operation_id: selected.id })
      if (error) throw error
    }, 'Operation started and investor balances snapshotted.')
  }

  async function closeOperation() {
    if (!selected) return
    await run(async () => {
      const { error } = await supabase.rpc('close_operation', {
        p_operation_id: selected.id,
        p_gross_profit_usd: Number(grossProfit),
      })
      if (error) throw error
    }, 'Operation closed and allocations calculated.')
  }

  async function approveProfits() {
    if (!selected) return
    await run(async () => {
      const { error } = await supabase.rpc('approve_operation_profits', { p_operation_id: selected.id })
      if (error) throw error
    }, 'Profit/loss allocations posted to investor accounts.')
  }

  if (loading) return <main className="min-h-screen bg-[#071426] p-8 text-white">Loading operations...</main>

  return (
    <main className="min-h-screen bg-[#071426] p-5 text-white md:p-9">
      <div className="mx-auto max-w-6xl">
        <button onClick={() => router.push('/admin')} className="mb-6 text-sm text-[#d4b46a]">
          &lt;- Admin dashboard
        </button>
        <h1 className="text-3xl font-bold text-[#d4b46a]">Operations management</h1>
        <p className="mt-2 text-slate-400">Create, start, expense, close and distribute an operation.</p>
        {error && <p className="mt-5 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}
        {message && <p className="mt-5 rounded-lg bg-emerald-950/50 p-3 text-emerald-300">{message}</p>}

        <section className={`${panel} mt-7`}>
          <h2 className="text-xl font-semibold text-[#d4b46a]">Create operation</h2>
          <form onSubmit={createOperation} className="mt-4 grid gap-3 md:grid-cols-2">
            <input
              className={field}
              placeholder="Operation title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
            />
            <select className={field} value={operationType} onChange={(e) => setOperationType(e.target.value)}>
              {types.map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </select>
            <textarea
              className={field}
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <div className="grid grid-cols-2 gap-3">
              <select className={field} value={assetCode} onChange={(e) => setAssetCode(e.target.value)}>
                {activeAssets.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
              <input
                className={field}
                type="number"
                min="0.000001"
                step="any"
                placeholder="Quantity"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                required
              />
            </div>
            <input
              className={field}
              type="number"
              min="0.000001"
              step="any"
              placeholder="Valuation price USD per unit (required to start)"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              required
            />
            <input
              className={field}
              placeholder="Valuation basis"
              value={valuationBasis}
              onChange={(e) => setValuationBasis(e.target.value)}
              required
            />
            <button className={`${btn} md:col-span-2`} disabled={busy || !activeAssets.length}>
              Create draft
            </button>
          </form>
          <p className="mt-2 text-xs text-slate-500">
            Each operation is restricted to one eligible asset, consistent with the existing accounting rule.
          </p>
        </section>

        <section className={`${panel} mt-6`}>
          <h2 className="text-xl font-semibold text-[#d4b46a]">Operations</h2>
          <div className="mt-4 grid gap-2 md:grid-cols-2">
            {operations.map((o) => (
              <button
                key={o.id}
                onClick={() => setSelectedId(o.id)}
                className={`rounded-lg border p-4 text-left ${selectedId === o.id ? 'border-[#d4b46a] bg-[#17314d]' : 'border-slate-700 bg-[#071426]'}`}
              >
                <span className="font-semibold">
                  #{o.operation_number} - {o.title}
                </span>
                <span className="mt-1 block text-sm text-slate-400">
                  {o.operation_type.replaceAll('_', ' ')} - {o.status}
                </span>
              </button>
            ))}
            {!operations.length && <p className="text-slate-400">No operations created yet.</p>}
          </div>
        </section>

        {selected && (
          <section className={`${panel} mt-6`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-semibold">{selected.title}</h2>
                <p className="mt-1 text-sm text-slate-400">
                  Operation #{selected.operation_number} - {selected.status}
                </p>
              </div>
              <span className="rounded-full border border-[#c5a45e]/40 px-3 py-1 text-sm">{selected.status}</span>
            </div>
            <div className="mt-5 rounded-lg bg-[#071426] p-4">
              <h3 className="font-semibold text-[#d4b46a]">Operation asset</h3>
              {operationAsset ? (
                <p className="mt-2">
                  {operationAsset.asset_code}: {Number(operationAsset.quantity_used).toLocaleString()} units - valuation{' '}
                  {operationAsset.unit_price_usd ?? 'N/A'} USD/unit
                </p>
              ) : (
                <p className="mt-2 text-slate-400">No asset row found.</p>
              )}
            </div>

            {['draft', 'planned'].includes(selected.status) && (
              <div className="mt-5">
                <button
                  className={btn}
                  disabled={busy || !operationAsset?.unit_price_usd}
                  onClick={() => startOperation()}
                >
                  Start operation - capture investor balances
                </button>
                {!operationAsset?.unit_price_usd && (
                  <p className="mt-2 text-sm text-amber-300">
                    A positive USD valuation price is required before starting.
                  </p>
                )}
              </div>
            )}

            {['active', 'closing'].includes(selected.status) && (
              <>
                <div className="mt-6">
                  <h3 className="font-semibold text-[#d4b46a]">Record expense</h3>
                  <form onSubmit={addExpense} className="mt-3 grid gap-3 md:grid-cols-2">
                    <input
                      className={field}
                      placeholder="Expense description"
                      value={expenseDescription}
                      onChange={(e) => setExpenseDescription(e.target.value)}
                      required
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        className={field}
                        type="number"
                        min="0.000001"
                        step="any"
                        placeholder="Amount"
                        value={expenseAmount}
                        onChange={(e) => setExpenseAmount(e.target.value)}
                        required
                      />
                      <select className={field} value={expenseAsset} onChange={(e) => setExpenseAsset(e.target.value)}>
                        {activeAssets.map((a) => (
                          <option key={a.code} value={a.code}>
                            {a.code}
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      className={field}
                      type="number"
                      min="0.000001"
                      step="any"
                      placeholder="USD equivalent (required)"
                      value={expenseUsd}
                      onChange={(e) => setExpenseUsd(e.target.value)}
                      required
                    />
                    <button className={btn} disabled={busy}>
                      Add expense
                    </button>
                  </form>
                </div>
                <div className="mt-5">
                  <h3 className="font-semibold">Expenses</h3>
                  {expenses.map((x) => (
                    <p key={x.id} className="border-b border-slate-700 py-2 text-sm">
                      {x.description}: {x.amount} {x.asset_code} - USD {x.amount_usd}
                    </p>
                  ))}
                  {!expenses.length && <p className="mt-2 text-sm text-slate-400">No expenses recorded.</p>}
                </div>
                <div className="mt-6 rounded-lg border border-amber-500/30 p-4">
                  <h3 className="font-semibold text-[#d4b46a]">Close operation</h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Enter gross result in USD before expenses. The existing database function calculates net allocation.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-3">
                    <input
                      className={`${field} max-w-xs`}
                      type="number"
                      step="any"
                      value={grossProfit}
                      onChange={(e) => setGrossProfit(e.target.value)}
                      placeholder="Gross profit / loss USD"
                    />
                    <button className={btn} disabled={busy || grossProfit === ''} onClick={() => closeOperation()}>
                      Close and calculate allocations
                    </button>
                  </div>
                </div>
              </>
            )}

            {selected.status === 'closed' && (
              <div className="mt-6">
                <h3 className="font-semibold text-[#d4b46a]">Profit allocations</h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-slate-400">
                      <tr>
                        <th className="p-2">Investor ID</th>
                        <th className="p-2">Eligible balance</th>
                        <th className="p-2">Profit / loss USD</th>
                        <th className="p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {allocations.map((a) => (
                        <tr key={a.id} className="border-t border-slate-700">
                          <td className="p-2">{a.investor_id}</td>
                          <td className="p-2">
                            {a.eligible_balance} {a.eligible_asset_code}
                          </td>
                          <td className="p-2">{Number(a.profit_usd).toFixed(2)}</td>
                          <td className="p-2">{a.approved ? 'Posted' : 'Pending approval'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {allocations.some((a) => !a.approved) && (
                  <button className={`${btn} mt-4`} disabled={busy} onClick={() => approveProfits()}>
                    Approve and post investor profits
                  </button>
                )}
                {!allocations.length && <p className="mt-2 text-slate-400">No allocation rows returned.</p>}
              </div>
            )}
          </section>
        )}
      </div>
    </main>
  )
}
