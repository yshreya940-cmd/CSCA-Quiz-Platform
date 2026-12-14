# Archived Supabase Edge Functions

These exact function sources were retrieved read-only from Supabase project `eqyircubnaqgdenqfxri` on December 14, 2026.

The original `index.ts` files are stored as `index.ts.txt` to preserve their exact text while keeping Deno-only archival code outside the application’s Node/React TypeScript compilation.

All six functions are retired one-off account operations. Each returns HTTP 410 and has JWT verification enabled in its deployed configuration. They are retained here for inventory completeness. The running quiz platform uses the Express API in `server/`; it does not rely on these retired functions.

Do not restore older provisioning logic or redeploy these archival files as part of an application release. Student records, credentials and previous provisioning payloads are excluded.

| Function | Deployed version |
| --- | --- |
| `csca-student-provision-20261027` | 2 |
| `csca-student-add-20261028` | 2 |
| `csca-student-add-20261103` | 2 |
| `csca-student-add-20261109` | 2 |
| `csca-student-add-20261110` | 2 |
| `csca-student-revoke-20261028` | 3 |
