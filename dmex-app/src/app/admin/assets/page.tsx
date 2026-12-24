'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabase'

type Asset = {
  code: string
  name: string
  unit: string
  is_active: boolean
  created_at?: string
}

export default function AdminAssetsPage() {
  const router = useRouter()
  const [assets, setAssets] = useState<Asset[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [unit, setUnit] = useState('')

  async function loadAssets() {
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
      .from('assets')
      .select('code, name, unit, is_active, created_at')
      .order('code')

    if (queryError) {
      setError(queryError.message)
    } else {
      setAssets((data as Asset[]) || [])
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
        .from('assets')
        .select('code, name, unit, is_active, created_at')
        .order('code')

      if (!active) return
      if (queryError) {
        setError(queryError.message)
      } else {
        setAssets((data as Asset[]) || [])
        setError('')
      }
      setLoading(false)
    }

    void init()

    return () => {
      active = false
    }
  }, [router])

  async function addAsset(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    setMessage('')

    const { error: insertError } = await supabase.from('assets').insert({
      code: code.trim().toUpperCase(),
      name: name.trim(),
      unit: unit.trim(),
      is_active: true,
    })

    if (insertError) {
      setError(insertError.message)
    } else {
      setMessage('Asset added.')
      setCode('')
      setName('')
      setUnit('')
      await loadAssets()
    }
    setBusy(false)
  }

  async function toggleActive(asset: Asset) {
    setBusy(true)
    setError('')
    setMessage('')

    const { error: updateError } = await supabase
      .from('assets')
      .update({ is_active: !asset.is_active })
      .eq('code', asset.code)

    if (updateError) {
      setError(updateError.message)
    } else {
      setMessage(`${asset.code} ${asset.is_active ? 'deactivated' : 'activated'}.`)
      await loadAssets()
    }
    setBusy(false)
  }

  return (
    <main className="min-h-screen bg-[#071426] p-6 text-white md:p-10">
      <button onClick={() => router.push('/admin')} className="mb-8 text-sm text-[#d4b46a]">
        &lt;- Back to Dashboard
      </button>

      <h1 className="text-3xl font-bold text-[#d4b46a]">Assets Management</h1>
      <p className="mt-2 text-slate-400">Manage registered assets and units.</p>

      {error && <p className="mt-5 rounded-lg bg-red-950/60 p-3 text-red-300">{error}</p>}
      {message && <p className="mt-5 rounded-lg bg-emerald-950/50 p-3 text-emerald-300">{message}</p>}

      <section className="mt-8 rounded-xl border border-[#c5a45e]/20 bg-[#10243b] p-6">
        <h2 className="text-xl font-semibold text-[#d4b46a]">Add Asset</h2>
        <form onSubmit={addAsset} className="mt-5 grid gap-4 md:grid-cols-3">
          <input
            className="rounded-lg border border-slate-600 bg-[#071426] p-3 uppercase"
            placeholder="Code (e.g. XAU)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            required
          />
          <input
            className="rounded-lg border border-slate-600 bg-[#071426] p-3"
            placeholder="Name (e.g. Gold)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
          <input
            className="rounded-lg border border-slate-600 bg-[#071426] p-3"
            placeholder="Unit (e.g. grams)"
            value={unit}
            onChange={(e) => setUnit(e.target.value)}
            required
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-[#d4b46a] px-5 py-3 font-semibold text-[#071426] disabled:opacity-50 md:col-span-3"
          >
            Add Asset
          </button>
        </form>
      </section>

      <div className="mt-8 overflow-x-auto rounded-xl border border-slate-700">
        {loading ? (
          <p className="p-6 text-slate-400">Loading assets...</p>
        ) : (
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead className="bg-[#10243b] text-[#d4b46a]">
              <tr>
                <th className="p-4">Code</th>
                <th className="p-4">Name</th>
                <th className="p-4">Unit</th>
                <th className="p-4">Status</th>
                <th className="p-4">Action</th>
              </tr>
            </thead>
            <tbody>
              {assets.map((asset) => (
                <tr key={asset.code} className="border-t border-slate-700">
                  <td className="p-4 font-semibold">{asset.code}</td>
                  <td className="p-4">{asset.name}</td>
                  <td className="p-4">{asset.unit}</td>
                  <td className="p-4">
                    <span
                      className={`rounded-full px-3 py-1 text-xs ${
                        asset.is_active ? 'bg-green-500/10 text-green-400' : 'bg-red-500/10 text-red-400'
                      }`}
                    >
                      {asset.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  <td className="p-4">
                    <button
                      disabled={busy}
                      onClick={() => toggleActive(asset)}
                      className="rounded-lg border border-[#c5a45e]/40 px-4 py-2 text-[#d4b46a] disabled:opacity-50"
                    >
                      {asset.is_active ? 'Deactivate' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </main>
  )
}
