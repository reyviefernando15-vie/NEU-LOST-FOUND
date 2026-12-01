# NEU Campus Lost & Found

A static New Era University lost-and-found app for browsing campus item reports, submitting ownership claims, and letting campus administrators manage reports and found-item retention. It uses plain HTML, CSS, and JavaScript with Supabase for authentication, database records, and image storage.

## Features

- NEU logo and responsive sign-in and registration screens.
- Search and filter for approved lost and found reports.
- Ownership claims with proof text and a private school-ID photo upload.
- Admin review of item reports and claims, including approve and reject actions.
- Admin inventory handling, retention-based archiving, and statistics reset.
- Verified item deletion: the app confirms that Supabase removed the item before attempting photo cleanup, records deletion history, and refreshes the console.
- Admin deletion-history list with clear and CSV export controls.
- CSV exports for items, claims, deletion history, or a combined export. Claims exports intentionally omit school-ID numbers and private ID-photo paths.
- My Activity for signed-in non-admin users and sign out.

## Roles

| Role | Capabilities |
| --- | --- |
| Student | Search and filter reports, submit ownership claims, and view personal activity. |
| Faculty | Search and filter reports, submit ownership claims, and view personal activity. |
| Staff | Search and filter reports, submit ownership claims, and view personal activity. |
| Admin | Report items, review reports and claims, manage found-item storage and retention, archive or dispose of items, delete items, view or clear deletion history, reset statistics, and export data. |

Roles are stored in Supabase profiles. Registration only offers student, faculty, and staff; grant administrator access through a trusted Supabase process. Client-side checks are only for the interface—database and Storage access must remain protected by Supabase RLS policies.

## Tech stack

- Static HTML, CSS, and vanilla JavaScript; no build step.
- Supabase JavaScript v2 loaded from its CDN.
- Supabase Auth, Postgres, and Storage.
- `assets/neu-logo.png` for the NEU logo and favicon.

## Supabase setup

1. Create a Supabase project. Follow [`supabase/SETUP.md`](./supabase/SETUP.md) for dashboard setup, email confirmation, and test-account guidance.
2. In the Supabase SQL Editor, run [`supabase/schema.sql`](./supabase/schema.sql). It creates the core tables, signup trigger, RPC, RLS policies, buckets, and Storage policies. Review the schema before running it against a project that already contains data.
3. Configure `SUPABASE_URL` and the publishable key in `script.js` using the project's API settings. Never put a service-role key in this static app. RLS policies—not JavaScript role checks—must enforce authorization.
4. Register the first account with an `@neu.edu.ph` email, then promote that profile to `admin` using the SQL in the setup guide. Public registration must never grant the admin role.

The migration assumes the core application tables, the `profiles.role` column, and the `claims.item_id` / `items.id` relationship already exist. It does not create or rename those core tables.

## Run locally

From the project directory, start a static server:

```sh
npx serve .
```

Open the local URL printed by `serve`. The app can also be hosted as static files; no compilation or bundling is required.

## CSV privacy

CSV exports can contain student names, contact details, claim descriptions, and other personal data. Although claim exports exclude school-ID numbers and private photo paths, treat every export as sensitive personal information. Handle, store, share, and retain exported data in accordance with the Philippine Data Privacy Act of 2012 (Republic Act No. 10173) and your institution's policies. Restrict access and delete files when they are no longer required.
