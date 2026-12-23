# Rules for `web/`

They apply to TypeScript here, not to Swift.

- Use `npm`, never `pnpm` or `yarn`. Run commands from `web/`.
- `npm run typecheck` does not find an invalid route export. Only `next build` does, and it stops the deploy. Run `npm run build` after you add or change exports in a `route.ts`. It needs a database: CI runs it in `Migrations and RLS`.
- Server routes use the Node.js runtime, not Edge.

## Where code goes

- Every query on the Supabase database (`.from()` or raw SQL) lives in `lib/supabase/queries/<domain>-supabase-query.ts`. Routes, components and domain code import it from there.
- Every new named type and Zod schema lives in `lib/types/<domain>/`. Props used once stay inline in the component. An older file elsewhere is not an example to copy: move a declaration only when your change edits it.

## Validate once, at the boundary

- Parse untrusted data with Zod where it enters: request bodies, parameters, provider responses, webhooks, `process.env`, files. After that, trust the type: no repeated checks, no `??` for values that are always present, no `try`/`catch` around internal calls.
- Use `apiRoute`, `readJson`, `ApiError` and `errorResponse` from `lib/http.ts`. Let unexpected failures reach that boundary.
- Authentication, authorization, Fight state, scoring and idempotency checks are business rules, not repeated checks. Keep them.
- Write the schema first and derive the type: `fightSummarySchema`, then `type FightSummary = z.infer<typeof fightSummarySchema>`. For a set of literals, use a const array with `z.enum`, not a TypeScript `enum`.

## Few, deep functions

- Write one function that reads from top to bottom. Add a helper only when it has two callers or hides real complexity. A normal feature adds one to three functions.
- Write a comment only for a reason that the code cannot show.
