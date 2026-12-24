'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type DashboardCounts = {
  investors: number
  assets: number
  operations: number
  pendingWithdrawals: number
}

const initialCounts: DashboardCounts = {
  investors: 0,
  assets: 0,
  operations: 0,
  pendingWithdrawals: 0,
}

export default function AdminDashboard() {
  const router = useRouter()

  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(true)
  const [counts, setCounts] = useState(initialCounts)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async () => {
    setError('')

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      router.replace('/')
      return
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('role, is_active')
      .eq('id', user.id)
      .single()

    if (profileError || profile?.role !== 'admin' || profile?.is_active !== true) {
      router.replace('/')
      return
    }

    setEmail(user.email || '')

    const [investorsResult, assetsResult, operationsResult, withdrawalsResult] =
      await Promise.all([
        supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'investor')
          .eq('is_active', true),

        supabase
          .from('assets')
          .select('code', { count: 'exact', head: true })
          .eq('is_active', true),

        supabase.from('operations').select('id', { count: 'exact', head: true }),

        supabase
          .from('withdrawal_requests')
          .select('id', { count: 'exact', head: true })
          .eq('status', 'pending'),
      ])

    const queryError =
      investorsResult.error ||
      assetsResult.error ||
      operationsResult.error ||
      withdrawalsResult.error

    if (queryError) {
      setError(queryError.message)
    }

    setCounts({
      investors: investorsResult.count ?? 0,
      assets: assetsResult.count ?? 0,
      operations: operationsResult.count ?? 0,
      pendingWithdrawals: withdrawalsResult.count ?? 0,
    })

    setLoading(false)
  }, [router])

  useEffect(() => {
    let active = true

    async function init() {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser()
      if (!active) return

      if (authError || !user) {
        router.replace('/')
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role, is_active')
        .eq('id', user.id)
        .single()

      if (!active) return
      if (profileError || profile?.role !== 'admin' || profile?.is_active !== true) {
        router.replace('/')
        return
      }

      setEmail(user.email || '')

      const [investorsResult, assetsResult, operationsResult, withdrawalsResult] =
        await Promise.all([
          supabase
            .from('profiles')
            .select('id', { count: 'exact', head: true })
            .eq('role', 'investor')
            .eq('is_active', true),

          supabase
            .from('assets')
            .select('code', { count: 'exact', head: true })
            .eq('is_active', true),

          supabase.from('operations').select('id', { count: 'exact', head: true }),

          supabase
            .from('withdrawal_requests')
            .select('id', { count: 'exact', head: true })
            .eq('status', 'pending'),
        ])

      if (!active) return

      const queryError =
        investorsResult.error ||
        assetsResult.error ||
        operationsResult.error ||
        withdrawalsResult.error

      if (queryError) {
        setError(queryError.message)
      }

      setCounts({
        investors: investorsResult.count ?? 0,
        assets: assetsResult.count ?? 0,
        operations: operationsResult.count ?? 0,
        pendingWithdrawals: withdrawalsResult.count ?? 0,
      })

      setLoading(false)
    }

    void init()

    return () => {
      active = false
    }
  }, [router])

  async function logout() {
    await supabase.auth.signOut()
    router.replace('/')
  }

  const cards = [
    {
      title: 'Investors',
      value: counts.investors,
      description: 'Active investor accounts',
      path: '/admin/investors',
    },
    {
      title: 'Assets',
      value: counts.assets,
      description: 'Active registered assets',
      path: '/admin/assets',
    },
    {
      title: 'Operations',
      value: counts.operations,
      description: 'All recorded operations',
      path: '/admin/operations',
    },
    {
      title: 'Withdrawals',
      value: counts.pendingWithdrawals,
      description: 'Requests awaiting review',
      path: '/admin/withdrawals',
    },
  ]

  if (loading) {
    return (
      <main className="min-h-screen bg-[#071426] p-10 text-white">
        Loading DMEX dashboard...
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#071426] text-white">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#c5a45e]/30 px-6 py-5">
        <div>
          <h1 className="text-2xl font-bold tracking-wider text-[#d4b46a]">DMEX</h1>
          <p className="text-sm text-slate-400">Investment Portfolio Management</p>
        </div>

        <div className="flex items-center gap-4">
          <span className="text-sm text-slate-300">{email}</span>

          <button
            onClick={logout}
            className="rounded-lg border border-slate-600 px-4 py-2 text-sm transition hover:border-[#d4b46a]"
          >
            Sign Out
          </button>
        </div>
      </header>

      <section className="mx-auto max-w-7xl p-6 md:p-10">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-sm font-semibold tracking-widest text-[#d4b46a]">
              ADMINISTRATION
            </p>

            <h2 className="text-3xl font-bold">Admin Dashboard</h2>

            <p className="mt-2 text-slate-400">
              Manage investors, assets, operations and withdrawals.
            </p>
          </div>

          <button
            onClick={loadDashboard}
            className="rounded-lg border border-[#c5a45e]/40 px-4 py-2 text-sm text-[#d4b46a] hover:bg-[#10243b]"
          >
            Refresh Data
          </button>
        </div>

        {error && (
          <div className="mt-6 rounded-lg border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-300">
            Unable to load some dashboard data: {error}
          </div>
        )}

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((card) => (
            <button
              key={card.title}
              onClick={() => router.push(card.path)}
              className="rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6 text-left transition hover:-translate-y-1 hover:border-[#d4b46a] hover:bg-[#17314d]"
            >
              <p className="text-sm text-slate-400">{card.title}</p>

              <p className="mt-3 text-4xl font-bold text-[#d4b46a]">{card.value}</p>

              <p className="mt-3 text-sm text-slate-400">{card.description}</p>

              <p className="mt-5 text-xs font-semibold text-[#d4b46a]">OPEN SECTION -&gt;</p>
            </button>
          ))}
        </div>

        <div className="mt-10 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
          <h3 className="text-lg font-semibold text-[#d4b46a]">Portfolio Management</h3>

          <p className="mt-2 text-sm leading-6 text-slate-400">
            Manage investor capital, record operations, monitor hedging positions, review profit
            allocations and control withdrawal requests.
          </p>

          <div className="mt-4 flex gap-3">
            <button
              onClick={() => router.push('/admin/deposits')}
              className="rounded-lg border border-[#c5a45e]/40 px-5 py-3 text-sm text-[#d4b46a] hover:bg-[#10243b]"
            >
              Review Deposit Requests
            </button>
            <button
              onClick={() => router.push('/admin/withdrawals')}
              className="rounded-lg border border-[#c5a45e]/40 px-5 py-3 text-sm text-[#d4b46a] hover:bg-[#10243b]"
            >
              Review Withdrawal Requests
            </button>
          </div>
        </div>
      </section>
    </main>
  )
}
