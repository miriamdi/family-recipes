# 🍲 Family Recipes

A Hebrew (right-to-left) website for a family's recipes, free to run.
React + Vite, data in Supabase, hosted on GitHub Pages.

## Features

- **Recipe book**: categories, tags, search, likes, photo galleries
- **Quantity multiplier**: scale a recipe; amounts switch units and round to measurable fractions
- **Family send link**: relatives send a recipe as text or photos, with no account. It waits in the admin's inbox until approved.
- **Import from text**: paste a WhatsApp message or a web page and the form fills itself (title, ingredients, amounts, steps, times)
- **Logins by email link**: no passwords. Only emails on the family list can log in.
- **Email alert** to the admin on every new submission (optional)

## Who can do what

| Who | How they get in | What they can do |
|---|---|---|
| Anyone | Opens the site | Read recipes, like them |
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

**Fork** this repository on GitHub, or create your own repository and push this code to it. The site will be at
`https://<your-github-username>.github.io/<repo-name>/`. The address is worked out automatically from the repository name, so there's nothing to edit.

## 3. Database (Supabase)

1. In Supabase, click **New project**. Save the database password somewhere safe.
2. **Project Settings → API**: copy the **Project URL** and the **anon** key. (Leave the **service_role** key there: it is secret and must never go in the website or GitHub.)
3. **SQL Editor**: run the files in [`supabase/setup/`](supabase/setup) in order, `01` to `06`, then `08`. Before running each one, replace `admin@example.com` with your own email (lowercase).
   `07_email_notifications.sql` is optional (see step 8).
4. **Storage**: create a **public** bucket named `recipes-images`. The private `recipe-submissions` bucket is created by `04`.

## 4. Server functions

The add-recipe form saves through a Supabase Edge Function.

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>   # the part before .supabase.co
npx supabase functions deploy recipe-submit
npx supabase functions deploy reaction-upsert --no-verify-jwt
```

No extra secret is needed: Supabase gives every Edge Function its own service_role key automatically.

## 5. Who may log in

Add yourself and the family to the `approved_emails` table (**Table Editor**, or SQL):

```sql
INSERT INTO approved_emails (email) VALUES ('you@example.com'), ('mom@example.com');
```

## 6. Login emails

1. **Authentication → URL Configuration**: set **Site URL** to your site address. Add it under **Redirect URLs** as well, together with `http://localhost:5173` for local testing.
2. **Authentication → Emails → SMTP Settings**: connect a real email service. Supabase's built-in email only sends a few emails an hour, and only to your own Supabase team, so family members wouldn't get their links. Two options:
   - **Gmail**: host `smtp.gmail.com`, port `465`, your address, and an [app password](https://myaccount.google.com/apppasswords) (needs 2-step verification)
   - **Resend** with your own domain: [guide](https://resend.com/docs/send-with-supabase-smtp)

## 7. Publish

1. In your GitHub repository go to **Settings → Secrets and variables → Actions** and add:

   | Secret | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Project URL |
   | `VITE_SUPABASE_ANON_KEY` | **anon** key (never the service_role key) |
   | `VITE_ADMIN_EMAIL` | The admin's email |

2. **Settings → Pages → Source**: choose **GitHub Actions**.
3. Push to `main`. Every push rebuilds and publishes the site (follow it in the **Actions** tab).

## 8. Optional extras

**Inbox email alerts.** Run `07_email_notifications.sql`. Before running it, replace both the email and the site address in the file. Then store your Resend API key:

```sql
INSERT INTO private.settings (key, value) VALUES ('resend_api_key', 're_...')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
```

Without your own domain, Resend only delivers to the address you signed up with, so use the admin email.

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

## 10. Share the send link

Log in as the admin and open the inbox. Copy the send link and share it with the family. If it leaks, make a new one (the old link stops working right away):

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
| `src/components/` | Pages and UI (recipe list, recipe page, add-recipe form, inbox, send page) |
| `src/lib/` | Supabase client, settings, amount formatting, the text-import reader |
| `supabase/setup/` | Database setup, run once in order |
| `supabase/functions/` | Edge Functions (`recipe-submit`, `reaction-upsert`) |

## Keys and secrets at a glance

| What | Where | Secret? |
|---|---|---|
| Project URL, anon key, admin email | `.env.local` and GitHub secrets | No (visible in the site anyway) |
| service_role key | nowhere (Supabase provides it to the Edge Functions) | **Yes** |
| Family key | Created by `05`, shared as the send link | Family only |
| SMTP password, Resend key | Supabase settings / `private.settings` | **Yes** |

Never commit `.env.local` (git ignores it).
