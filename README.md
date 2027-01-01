# PROJECT JARVIS

Day-to-day use: see [USER_GUIDE.md](USER_GUIDE.md). Database check: `supabase/security_check.sql`.

## Status
| Area | Status |
|---|---|
| Interface, 17-section navigation, 4 themes | Tested in Chrome (iPad and phone sizes) |
| Command Centre, basic tasks, briefing | Tested in local mode |
| Database (25 tables, Row Level Security) | Tested on an in-process Postgres with a stand-in for Supabase auth |
| Sign-up, sign-in, password reset, account deletion | Implemented, NOT yet tested against a real Supabase project |
| Home Screen install, Safari on iPadOS, dictation, read aloud | Implemented, NOT yet tested on a real device |
| AI chat (Gemini), task actions, history, Memory Centre | Tested with a simulated Gemini and database; not yet with the real ones |
| Live voice (Phase 3, Gemini Live) | Tested with a simulated voice server; not yet with real Gemini or an iPad |
| Phase 4: tasks, daily planner, calendar, reminders, notes | Tested in a browser in local mode; new JARVIS actions not yet tried with real Gemini |
| Phase 5: courses, timetable, assignments, exams, Study Mode, GPA, files | Tested automatically; owner confirmed upload and summaries work |
| Phase 6: finance, goals, habits, achievements | Owner confirmed it works |
| Phase 7: Automation Centre (Apple Shortcuts) and Media Centre | Owner confirmed a timer shortcut works on iPad |
| Offline saving | Tested in a desktop browser; not yet on iPad |
| Alerts while the app is closed (web push) | Owner confirmed a test alert arrived |
| Spotify controls (Media page) | Owner confirmed they work |
| Revision Centre, morning briefing, Start studying, photo to notes | Tested with stand-ins; needs `0004_study.sql`; not yet tried on iPad |
| Spotify by chat and voice | Tested with a stand-in Spotify and Gemini; not yet with the real ones |
| Morning briefing alert, Ask a file, answer marking, web research | Tested with stand-ins; not yet on iPad or with real Tavily |
| Exam Hall, Second Brain, Writing Studio, Opportunity Tracker | Tested with stand-ins; needs `0007_major.sql`; not yet on iPad |
| Mastery Engine, Autopilot, Guardian, Virtual Courtroom, Research Desk, Lecture Intelligence | Tested with stand-ins; need `0008_advanced.sql`; not yet on iPad |
| Phase 8: deployment checks and documentation | Security headers and guide done; live database check passed |

## Setup stage 1: database (works in Safari on iPad)
1. Go to supabase.com, sign up, and create a project on the Free plan. Save the database password somewhere safe.
2. Open **SQL Editor**, start a new query, paste ALL of `supabase/migrations/0001_init.sql`, and press **Run**.
   Expected: "Success. No rows returned". Run it once only.
3. Open **Project Settings > API Keys**. Note the Project URL and the **publishable** key (`sb_publishable_...`).
   Never put the **secret** key in this app.

## Setup stage 2: put it online (next, after stage 1 works)
Upload this folder to a private GitHub repository, import it into Vercel, and add
`VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as environment variables.
Then add the Vercel address in Supabase under Authentication > URL Configuration.
Finally, open it in Safari on the iPad: Share > Add to Home Screen.

## Run on a MacBook (optional, needs Node.js 20.19+ or 22.12+)
    npm install
    cp .env.example .env     # fill in the two VITE_ values, or leave blank for local mode
    npm run dev              # then open http://localhost:5173
    npm test                 # runs the automated tests

## File storage setup (once)
Run `supabase/migrations/0002_files.sql` in Supabase > SQL Editor. It creates a private `files` bucket (10 MB per file) that each user can only access inside their own folder.

## Study tools setup (once)
Run `supabase/migrations/0004_study.sql` in Supabase > SQL Editor.

## More file types (once)
Run `supabase/migrations/0005_formats.sql` in Supabase > SQL Editor.

## Morning briefing setup (once, after alerts)
Run `supabase/migrations/0006_morning.sql` in Supabase > SQL Editor. Choose the hour in Settings.

## Web research setup (once)
1. Sign up at tavily.com (free plan: 1,000 searches a month, no card needed).
2. In Vercel add `TAVILY_API_KEY` (no `VITE_` prefix) and redeploy.

## Exam Hall, Second Brain, Writing Studio, Opportunities (once)
Run `supabase/migrations/0007_major.sql` in Supabase > SQL Editor. Searching for opportunities also needs `TAVILY_API_KEY`.

## Advanced features setup (once, after alerts)
Run `supabase/migrations/0008_advanced.sql` in Supabase > SQL Editor. Research Desk also needs `TAVILY_API_KEY`.

## Alerts setup (once)
1. Run `supabase/migrations/0003_alerts.sql`.
2. In JARVIS: Settings > Server setup > Create keys. Add the three values in Vercel and redeploy.
3. Run the SQL the app shows, then tap **Turn on alerts**.

## Law Firm Simulator setup (once)
Run `supabase/migrations/0009_firm.sql` in Supabase > SQL Editor.

## Law Firm, Mission Mode, Past Questions (setup)

Run `supabase/migrations/0009_firm.sql`, then `supabase/migrations/0010_missions.sql`, each once in Supabase > SQL Editor. Mission Mode also needs closed-app alerts set up.

## Siri, Surprise Viva, Contract War Room, Mistake Autopsy (setup)

Run `supabase/migrations/0011_anywhere.sql` once in Supabase > SQL Editor, then follow Call with Siri inside the app.
