# DMEX Investment Portfolio (DPMI)

Next.js + Supabase web application for managing precious-metal investment portfolios, operations, profit allocations and withdrawal requests.

## Setup

1. Install dependencies:

```bash
cd dmex-app
npm install
```

2. Create `dmex-app/.env.local` using `.env.example` as a template:

```env
NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-supabase-service-role-key
```

`SUPABASE_SERVICE_ROLE_KEY` is required only for the `/api/admin/invite-investor` endpoint. Keep it server-side; never prefix it with `NEXT_PUBLIC_`.

3. Run locally:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Scripts

- `npm run dev` - start development server
- `npm run build` - create production build
- `npm run start` - run production server
- `npm run lint` - run ESLint

## Pages

- `/` - sign in
- `/auth/confirm` - set password after invitation
- `/investor` - investor portfolio, withdrawal requests, daily CSV report
- `/admin` - dashboard counts
- `/admin/investors` and `/admin/investors/[id]` - investor management and profile
- `/admin/assets` - asset registry
- `/admin/operations` - operations, expenses, profit allocations
- `/admin/withdrawals` - withdrawal review queue

## Database expectations

The app expects a Supabase project with tables including `profiles`, `assets`, `operations`, `operation_assets`, `operation_expenses`, `operation_balance_snapshots`, `profit_allocations`, `investor_asset_ledger`, and `withdrawal_requests`, plus RPC functions `submit_withdrawal_request`, `start_operation`, `close_operation`, and `approve_operation_profits`.
