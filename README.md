# STAR Labs website

Next.js App Router, Tailwind 4, Clerk (sign-in), Supabase (database), DeepSeek (tutor, including photos), Tap (payments). Hosted on Vercel: pushing to `main` updates starlabssa.com.

```
npm install
npm run dev        # http://localhost:3000
npm test           # checks every Modeler template is a closed, printable solid
npm run typecheck
```

## Settings (Vercel → Environment Variables)

| Name | Needed for |
| --- | --- |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_SIGN_IN_URL`, `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | Sign-in |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Database |
| `DEEPSEEK_API_KEY` | Tutor |
| `TAP_SECRET_KEY` | Payments. Until it is set, the pricing page says "On sale soon" |
| `NEXT_PUBLIC_SITE_URL` | `https://www.starlabssa.com`, in Production only. Where Tap returns buyers |
| `TAP_MERCHANT_ID`, `TUTOR_MODEL` | Optional overrides |

Run the SQL in `supabase/migrations` before deploying code that needs it. The tutor will not answer without `20261229_launch.sql`, or the course hub without `20261231_courses.sql`.

Prices and daily limits: `src/lib/plans.ts`.
