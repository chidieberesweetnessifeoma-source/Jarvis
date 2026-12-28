# PROJECT JARVIS

Day-to-day use: see [USER_GUIDE.md](USER_GUIDE.md). Database check: `supabase/security_check.sql`.

## Status
| Area | Status |
|---|---|
| Interface, 16-section navigation, 4 themes | Tested in Chrome (iPad and phone sizes) |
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
| Alerts while the app is closed (web push) | Tested with stand-ins; needs owner setup, not yet tried on iPad |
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

## Alerts setup (once)
1. Run `supabase/migrations/0003_alerts.sql`.
2. In JARVIS: Settings > Server setup > Create keys. Add the three values in Vercel and redeploy.
3. Run the SQL the app shows, then tap **Turn on alerts**.

## Spotify integration setup
1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard). Enable Web API access and register the exact callback URL, such as `https://YOUR-APP/api/spotify/callback`. For local development use `http://127.0.0.1:5173/api/spotify/callback` and open the app at `http://127.0.0.1:5173`.
2. In Supabase SQL Editor, run `supabase/migrations/0004_spotify.sql` once. It creates server-only connection and OAuth state tables.
3. Set `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET`, `SPOTIFY_REDIRECT_URI`, `SPOTIFY_TOKEN_KEY` and `SUPABASE_SERVICE_ROLE_KEY` in the server environment. Keep all five server-side. Generate the encryption key with `openssl rand -base64 32`. Keep it stable and secure. Changing it requires disconnecting and reconnecting accounts.
4. In Spotify’s app settings, add authorized users under User Management if the app uses the Personal tier. Spotify requires Premium for playback control and for the app owner on that tier.
5. Sign in to JARVIS, open Media, and select **Connect Spotify**. Approve the requested permissions. Open Spotify on a device and start playback to activate it before using the controls, Chat or Live Voice. Disconnect in Media to remove JARVIS’s stored credentials. You can also revoke access in Spotify’s account settings.

Spotify controls operate on an active Spotify Connect device. Device support for volume control varies. Spotify metadata is displayed directly in JARVIS and kept out of Gemini tool responses and saved chat history. Live Voice reads the current track using an on-device speech voice when one is available. Otherwise, the details appear in the transcript.
