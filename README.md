# Math Whizz

A bright, talk-out-loud math app for young kids. It covers adding and taking away from Kindergarten through Second grade. Each grade is a set of short lessons that ends in a Big Test, and passing the test earns that grade's medal. A Grown-ups page shows how your child is doing.

You can run it two ways:

- **[On your own computer](#run-it-on-your-computer)**, for devices on your home Wi-Fi. Progress is saved in a file on that computer.
- **[Online with Vercel + Supabase](#put-it-online-vercel--supabase)**, for any device, anywhere. Progress is saved in your Supabase database.

## Run it on your computer

You need [Node.js](https://nodejs.org) (there's nothing else to install). In this folder, run:

```powershell
node serve.js
```

It prints something like:

```
Math Whizz running at http://localhost:5173
On your home Wi-Fi: http://192.168.1.202:5173
Progress is saved in: file C:\Projects\math-whizz\data\db.json
```

- **On this computer:** open `http://localhost:5173`.
- **On a tablet at home:** open the "home Wi-Fi" address. The first time, Windows may ask whether to let Node.js through the firewall. Allow it on **private** networks.
- The computer has to stay on, with that window open, while your child plays.

Progress is saved in `data/db.json`, with a daily backup in `data/backups/` (the last 14 days). Copy the `data` folder somewhere safe now and then.

## Put it online (Vercel + Supabase)

Vercel hosts the app, and Supabase stores the progress (Vercel doesn't keep files between visits). Both have free plans. This takes about 15 minutes.

### 1. Create the Supabase database

1. In [Supabase](https://supabase.com/dashboard), create a **new project** for Math Whizz. It's best not to reuse another app's project, since the server's secret key can read everything in a project.
2. Open **SQL Editor → New query**, paste in everything from [`supabase/schema.sql`](supabase/schema.sql), and click **Run**. That creates two tables, `mw_kv` and `mw_attempts`, locked so only the Math Whizz server can use them.
3. Go to **Project Settings → API Keys** and note two things:
   - the **Project URL** (looks like `https://abcd1234.supabase.co`)
   - a **secret key** (starts with `sb_secret_…`). On an older project, use the `service_role` key instead.

   Keep the secret key private. Never put it in the app's pages or share it.

> Free Supabase projects pause after about a week with no activity. If that happens, open the project in Supabase and click **Restore**.

### 2. Pick a setup code

Make up a code, like `purple-giraffe-1234`. You'll type it once when creating the family login. It stops anyone else who finds your site from creating the login before you do.

### 3. Deploy to Vercel

From this folder (the first command asks you to log in to Vercel in your browser):

```powershell
npx vercel
```

Accept the defaults. Then add the three settings, pasting each value when asked and choosing all environments:

```powershell
npx vercel env add SUPABASE_URL
```

```powershell
npx vercel env add SUPABASE_SECRET_KEY
```

```powershell
npx vercel env add SETUP_CODE
```

(You can add them in the Vercel dashboard instead: **Project → Settings → Environment Variables**.)

Then publish:

```powershell
npx vercel --prod
```

Open the address it prints, enter your setup code, and create the family login. On the child's tablet, open the same address, log in once, and use **Add to Home Screen**.

**Using GitHub instead?** Push this folder to a GitHub repository, import it in Vercel, and add the same three environment variables before the first deploy. `.gitignore` already keeps the local `data` folder out of the repository.

### What's protected

- Login cookies are only sent over HTTPS and can't be read by page scripts.
- After 10 wrong passwords, logins from that address are blocked for 15 minutes.
- Passwords and login tokens are stored only as secure hashes.
- The Supabase tables can't be reached with Supabase's public key. Only the server's secret key can use them.
- The local `data` folder is never uploaded (see `.vercelignore`).

## How your child moves on

- Only answers right on the **first try** count. A lesson is 10 problems and passes at **8 right** (9 earns 2 stars, 10 earns 3). A Big Test is 15 problems and passes at **12 right**.
- Lessons open in order: each one opens only when every lesson before it is passed.
- Once a lesson can't be passed anymore (too many misses), the owl offers to **start over** with a big green 🔁. Your child can also keep going for practice. A lesson that isn't passed ends with the same green 🔁 to try again.
- Kindergarten moves from pictures, to no pictures, to typing the answer without choices.
- Replays only ever raise stars and never lower them.

## The Grown-ups page

On the home screen, **press and hold** the "Grown-ups" button at the bottom for a moment. You can also go to `/parent.html`. It shows:

- where your child is on the path, their medals and stars
- practice time and first-try accuracy for the last 7 days, compared with the week before
- questions answered per day for the last 14 days
- adding vs. taking away, and the problems missed most often
- every lesson's best stars, plays, best score and last played
- every session, question by question, with what your child answered and how long they took

You can also **reset progress** there. That locks the lessons again but keeps the history.

## Settings

| Variable | Where | What it does |
|---|---|---|
| `SUPABASE_URL` | Vercel (or local) | Your Supabase Project URL. With the key, progress goes to Supabase. |
| `SUPABASE_SECRET_KEY` | Vercel (or local) | Supabase secret key (`SUPABASE_SERVICE_ROLE_KEY` also works) |
| `SETUP_CODE` | Vercel (required), local (optional) | Code needed to create the family login |
| `PORT` | local | Port to serve on (default `5173`) |
| `HOST` | local | `127.0.0.1` allows this computer only (default: whole home network) |
| `DATA_DIR` | local | Where progress is saved (default `./data`) |

## Files

| File | What it is |
|---|---|
| `public/` | The app pages: kids' app (`index.html`, `app.js`, `style.css`), Grown-ups page (`parent.*`) and `curriculum.js` (all the lessons; edit here to change them) |
| `lib/core.js` | Login, sessions and saving progress, shared by both ways of running |
| `lib/store-file.js`, `lib/store-supabase.js` | Where progress is kept: the local file or Supabase |
| `api/` | One tiny file per API route, used by Vercel |
| `serve.js` | The server for running on your own computer |
| `supabase/schema.sql` | Creates the Supabase tables |
| `vercel.json` | Vercel settings: publish only `public/`, security headers |
