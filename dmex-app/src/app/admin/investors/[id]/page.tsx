
'use client'

import { Suspense, useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Investor = {
  id: string
  full_name: string | null
  role: string
  is_active: boolean
  created_at: string
}

function InvestorProfileContent() {
  const router = useRouter()
  const params = useParams()
  const id = params.id as string

  const [investor, setInvestor] = useState<Investor | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    async function loadProfile() {
      try {
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
          router.replace('/')
          return
        }

        const { data: admin, error: adminError } = await supabase
          .from('profiles')
          .select('role, is_active')
          .eq('id', user.id)
          .single()

        if (
          adminError ||
          admin?.role !== 'admin' ||
          admin?.is_active !== true
        ) {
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

        if (profileError) {
          setError(profileError.message)
        } else {
          setInvestor(data)
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load investor profile.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    if (id) loadProfile()

    return () => {
      cancelled = true
    }
  }, [id, router])

  if (loading) {
    return (
      <main className="min-h-screen bg-[#071426] p-10 text-white">
        Loading investor...
      </main>
    )
  }

  if (error || !investor) {
    return (
      <main className="min-h-screen bg-[#071426] p-10 text-white">
        <p className="text-red-400">
          {error || 'Investor not found.'}
        </p>

        <button
          onClick={() => router.back()}
          className="mt-5 text-[#d4b46a]"
        >
          Back
        </button>
      </main>
    )
  }

  const assets = [
    { name: 'Gold', code: 'XAU', unit: 'grams' },
    { name: 'Silver', code: 'XAG', unit: 'kg' },
    { name: 'US Dollar', code: 'USD', unit: 'USD' },
    { name: 'Iraqi Dinar', code: 'IQD', unit: 'IQD' },
  ]

  return (
    <main className="min-h-screen bg-[#071426] p-6 text-white md:p-10">
      <button
        onClick={() => router.push('/admin/investors')}
        className="mb-8 text-[#d4b46a]"
      >
        ← Back to Investors
      </button>

      <h1 className="text-3xl font-bold text-[#d4b46a]">
        Investor Profile
      </h1>

      <section className="mt-8 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h2 className="text-2xl font-semibold">
            {investor.full_name || 'Unnamed Investor'}
          </h2>

          <span className={`rounded-full px-3 py-1 text-sm ${
            investor.is_active
              ? 'bg-green-500/10 text-green-400'
              : 'bg-red-500/10 text-red-400'
          }`}>
            {investor.is_active ? 'Active' : 'Inactive'}
          </span>
        </div>

        <p className="mt-4 text-sm text-slate-400">
          Investor ID: {investor.id}
        </p>

        <p className="mt-2 text-slate-400">
          Registered: {new Date(investor.created_at).toLocaleDateString()}
        </p>
      </section>

      <h2 className="mt-10 text-xl font-semibold text-[#d4b46a]">
        Portfolio Assets
      </h2>

      <div className="mt-5 grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {assets.map((asset) => (
          <section
            key={asset.code}
            className="rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6"
          >
            <p className="text-slate-400">{asset.name}</p>

            <p className="mt-3 text-2xl font-bold text-[#d4b46a]">
              0.00
            </p>

            <p className="mt-1 text-sm text-slate-500">
              {asset.unit}
            </p>
          </section>
        ))}
      </div>

      <section className="mt-10 rounded-xl border border-slate-700 bg-[#10243b] p-6">
        <h2 className="text-xl font-semibold text-[#d4b46a]">
          Transaction History
        </h2>

        <p className="mt-4 text-slate-400">
          Transaction history will appear here once ledger
          calculations are implemented and verified.
        </p>
      </section>
    </main>
  )
}

export default function InvestorProfilePage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#071426] p-10 text-white">
          Loading investor profile...
        </main>
      }
    >
      <InvestorProfileContent />
    </Suspense>
  )
}
