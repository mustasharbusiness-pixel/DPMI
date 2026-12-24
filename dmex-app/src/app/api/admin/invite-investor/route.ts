
import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
export async function POST(request: Request) {
  try {
    const authorization = request.headers.get('Authorization')

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        { status: 401 }
      )
    }

    const token = authorization.replace('Bearer ', '')

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: 'Server configuration is incomplete.' },
        { status: 500 }
      )
    }

    const authClient = createClient(supabaseUrl, anonKey)
    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })

    const { data: { user }, error: authError } =
      await authClient.auth.getUser(token)

    if (authError || !user) {
      return NextResponse.json(
        { error: 'Invalid session.' },
        { status: 401 }
      )
    }

    const { data: profile, error: profileError } =
      await adminClient
        .from('profiles')
        .select('role, is_active')
        .eq('id', user.id)
        .single()

    if (
      profileError ||
      profile?.role !== 'admin' ||
      profile?.is_active === false
    ) {
      return NextResponse.json(
        { error: 'Admin access required.' },
        { status: 403 }
      )
    }

    const body = await request.json()
    const fullName = String(body.full_name || '').trim()
    const email = String(body.email || '').trim().toLowerCase()
    if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'Enter a valid name and email address.' },
        { status: 400 }
      )
    }

    const { data, error } =
      await adminClient.auth.admin.inviteUserByEmail(email, {
  data: {
    full_name: fullName,
    role: 'investor',
  },
  redirectTo: new URL('/auth/confirm', request.url).toString(),
})

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      )
    }

    return NextResponse.json({
      success: true,
      message: 'Investor invitation sent.',
      user_id: data.user?.id,
    })
  } catch (err) {
  console.error('INVESTOR INVITATION ERROR:', err)

  return NextResponse.json(
    {
      error: err instanceof Error
        ? err.message
        : 'Unexpected server error.',
    },
    { status: 500 }
  )
}
}
