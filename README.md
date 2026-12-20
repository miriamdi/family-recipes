# 🍲 Family Recipes

A Hebrew (right-to-left) website for a family's recipes, free to run.
React + Vite, data in Supabase, hosted on GitHub Pages.

## Features

- **Recipe book**: categories, tags, search, likes, photo galleries
- **Quantity multiplier**: scale a recipe; amounts switch units and round to measurable fractions
- **Family send link**: relatives send a recipe as text or photos, with no account. It waits in the admin's inbox until approved.
- **Import from text**: paste a WhatsApp message or a web page and the form fills itself (title, ingredients, amounts, steps, times)
- **Logins by email link**: no passwords. Only emails on the family list can log in.
- **Email alerts** to the admin (optional): on every new submission, and when someone not on the family list asks to log in
- **Weekly menu**: lunch and dinner for each day, plus a dessert and a bread, picked from the recipes
- **Stats page**: visits, popular recipes and searches
- **My account** (the 👤 button at the top left): change your display name, see the recipes you added or edited and the photos you uploaded, and log out

## Who can do what

| Who | How they get in | What they can do |
|---|---|---|
| Anyone | Opens the site | Read recipes, like them, see the stats page |
| Family with the send link | A private link with a secret key | Send recipes, photos and fixes to the inbox |
| Approved family members | Log in with their email | Add and edit recipes, upload photos |
| Admin | Logs in like members | All of the above, plus the inbox: approve or delete |

---

# Make one for your family

About an hour, all free.

## 1. Accounts

| Service | For | Sign up |
|---|---|---|
| **GitHub** | The code and the website hosting | https://github.com/signup |
| **Supabase** | Database, logins, photo storage | https://supabase.com/dashboard/sign-up |
| **An email service (SMTP)** | Sending login links to the family (step 6) | Gmail or Resend |
| **Resend** *(optional)* | Emailing you about new inbox items | https://resend.com/signup |

On your computer: [Node.js](https://nodejs.org) (LTS), [Git](https://git-scm.com/downloads), and an editor such as [VS Code](https://code.visualstudio.com).

## 2. Copy the code

1. On this repository's GitHub page, click **Fork** (top right). This makes your own copy. Your site will be at
   `https://<your-github-username>.github.io/<repo-name>/`. The address comes from the repository name, so there's nothing to edit.
2. Download your copy to your computer (needed once, for step 4). Open a terminal (in VS Code: **Terminal → New Terminal**) and run:

   ```bash
   git clone https://github.com/<your-github-username>/<repo-name>.git
   cd <repo-name>
   ```

## 3. Database (Supabase)

Supabase holds the recipes, the logins and the photos.

1. In Supabase, click **New project**. Pick any name and a region near you. Save the database password somewhere safe.
2. Open **Project Settings → API** and keep this page open. You'll need the **Project URL** and the **anon** (public) key in step 7.
   Leave the **service_role** key where it is: it is secret and must never go in the website or GitHub.
3. Create the database. In the left menu open **SQL Editor**. For each file in [`supabase/setup/`](supabase/setup), in order (`01`, `02`, `04`, `05`, `06`, `08`, `09`, then `11`):
   1. Open the file on GitHub and copy all its text.
   2. Paste it into a new query in the SQL Editor.
   3. Replace every `admin@example.com` with your own email, in lowercase.
   4. Click **Run**. It should say "Success". If one fails, fix it before moving to the next.

   `07_email_notifications.sql` and `10_access_requests.sql` are optional email alerts (see step 8).

These files create all the tables, permissions, the photo storage and the inbox, so nothing else needs to be set up by hand.

## 4. Server functions

Two small programs run on Supabase: one saves new recipes, one counts likes. Install them from the terminal, inside the project folder from step 2:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase functions deploy recipe-submit
npx supabase functions deploy reaction-upsert --no-verify-jwt
```

- `login` opens the browser for you to approve. If it asks for a verification code, copy it from the browser.
- `<your-project-ref>` is the code in your Project URL: in `https://abcdefgh.supabase.co` it is `abcdefgh`.
- When asked "Deploy … ?", the answer is set to **No**: press the left arrow to choose **Yes**, then Enter.
- "Docker is not running" is only a warning and can be ignored.

No other secret is needed: Supabase gives the functions the keys they need automatically.

## 5. Who may log in

Only emails on the family list can log in. In the **SQL Editor**, add yourself and the family (emails in lowercase):

```sql
INSERT INTO approved_emails (email) VALUES ('you@example.com'), ('mom@example.com');
```

You can add more people the same way at any time, or in **Table Editor → approved_emails → Insert row**.

## 6. Login emails

1. **Authentication → URL Configuration**: set **Site URL** to your site address. Add it under **Redirect URLs** as well, together with `http://localhost:5173` for local testing.
2. **Authentication → Emails → SMTP Settings**: connect a real email service (SMTP is the standard way websites send email). Supabase's built-in email only sends a few emails an hour, and only to your own Supabase team, so family members wouldn't get their links. Two options:
   - **Gmail**: host `smtp.gmail.com`, port `465`, username and sender email = your Gmail address, password = a Gmail [app password](https://myaccount.google.com/apppasswords) (not your normal password; Google only offers it once 2-step verification is on)
   - **Resend** with your own domain: [guide](https://resend.com/docs/send-with-supabase-smtp)

## 7. Publish

1. In your GitHub repository go to **Settings → Secrets and variables → Actions → New repository secret** and add these two (the website reads them when it is built):

   | Secret | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | **anon** key (never the service_role key) |

2. **Settings → Pages → Source**: choose **GitHub Actions**.
3. Start the first publish: open the **Actions** tab (on a fork, first click the green button that enables workflows), choose **Deploy to GitHub Pages** and click **Run workflow** (or push any change to `main`). After a few minutes the site is live at your address. From then on, every push to `main` republishes it automatically.

## 8. Optional extras

**Inbox email alerts.** Run `07_email_notifications.sql`. Before running it, replace both the email and the site address in the file. Then store your Resend API key:

```sql
INSERT INTO private.settings (key, value) VALUES ('resend_api_key', 're_...')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
```

Without your own domain, Resend only delivers to the address you signed up with, so use the admin email.

**Login requests.** Run `10_access_requests.sql` (after the Resend key above; replace the email in the file first). When someone tries to log in with an email that isn't on the family list, the site asks for their name and emails you the request, with the line to paste in the SQL Editor to approve it. To limit spam, each address can ask once a day, and at most 20 requests a day are sent. Without this file, they just see that their email isn't on the list.

**Likes through a server function.** Set `VITE_REACTIONS_API_URL` to `https://<ref>.supabase.co/functions/v1/reaction-upsert` (in `.env.local` and as a secret), and add it under `env:` in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

## 9. Weekly menu

`08_weekly_menu.sql` adds a weekly family menu at the top of the home page: lunch and dinner for each day, plus one dessert and one bread for the week. Each person has their own menu: a logged-in family member gets one menu on all their devices, and a device that opened the send link (without logging in) gets its own. Each new week starts with a random menu, and every meal can be changed or re-rolled.

The menu picks from:

| Slot | Recipes |
|------|---------|
| Lunch | tag `ארוחת צהריים` (a main meal with protein) |
| Dinner | tag `ארוחת ערב` (pancakes, pizza, quiche...) |
| Dessert | category `קינוחים`, without a meal tag |
| Bread | category `מאפים ולחמים`, without a meal tag |

Set the meal on each recipe in the add/edit form (**ארוחה בתפריט השבועי**). Tag your recipes before the first visit after running `08`, or press **🎲 תפריט חדש** afterwards.

## 10. Site statistics

`09_analytics.sql` (replace `admin@example.com` first, run after `08`) adds a public stats page at `#/stats`, linked at the top of every page as **סטטיסטיקות** (anyone can open it, no login needed). From top to bottom:

| Section | What it shows |
|---|---|
| מה חם עכשיו | Recipes in the book, times cooked, WhatsApp opens, typical prep time; trending this week (vs. last week, "חזר!" for comebacks), most viewed, most liked, most cooked, forgotten recipes |
| ספר המתכונים | Categories by views, the most common ingredients, quickest and longest recipes, how the book grew (by month, week or day) |
| איך משתמשים באתר | Searches, weekly menu use (menus made, redrawn, which recipes get swapped out), WhatsApp shares per recipe |
| כניסות לאתר | Views, visitors (new and returning), phone vs computer, hours, weekdays, visits per day |

"Cooked" counts the first ticked ingredient or step on a recipe. WhatsApp counts links made by the **שיתוף בוואטסאפ** button on each recipe. Pick a period (today, 7, 30, 90 days or everything); the page reloads every hour while open (or press ↻).

Each browser is counted by a random id it keeps for itself: no names, emails or IP addresses are stored, and the admin's own visits are not counted. Counting starts when the file is run.

## 11. Share the send link

Open your site, click **התחברות באמצעות אימייל**, and log in with the admin email (the link arrives by email). Open the inbox. Copy the send link and share it with the family. If it leaks, make a new one (the old link stops working right away):

```sql
UPDATE private.settings SET value = replace(gen_random_uuid()::text, '-', '') WHERE key = 'family_key';
```

---

## Development

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev                  # http://localhost:5173
```

| Path | What's there |
|---|---|
| `src/components/` | Pages and UI (recipe list, recipe page, add-recipe form, inbox, send page, stats, my account) |
| `src/lib/` | Supabase client, settings, amount formatting, the text-import reader |
| `supabase/setup/` | Database setup, run once in order |
| `supabase/functions/` | Edge Functions (`recipe-submit`, `reaction-upsert`) |

## Keys and secrets at a glance

| What | Where | Secret? |
|---|---|---|
| Project URL, anon key | `.env.local` and GitHub secrets | No (visible in the site anyway) |
| Admin email, family emails | Only in the database (the setup files). The site never shows them | Private |
| service_role key | nowhere (Supabase provides it to the Edge Functions) | **Yes** |
| Family key | Created by `05`, shared as the send link | Family only |
| SMTP password, Resend key | Supabase settings / `private.settings` | **Yes** |

Never commit `.env.local` (git ignores it).
