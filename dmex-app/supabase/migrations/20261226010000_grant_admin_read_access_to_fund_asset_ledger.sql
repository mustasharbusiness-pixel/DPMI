-- Allow signed-in users to query the fund ledger through the Data API.
-- Row-level security remains enabled and the existing SELECT policy limits
-- visible rows to administrators only.
GRANT SELECT ON TABLE public.fund_asset_ledger TO authenticated;
