# Divinaity

I Ching + Tarot drawn from this exact moment in time, interpreted by Claude, plus five charts: Gene Keys, Human Design, Western natal, Vedic and Numerology. Built and run by Made Happen (hello@madehappen.com).

## Partner readings (paid)

On a Vedic chart, paid accounts (and the preview) can set the chart beside another person (Ashtakoota / Guna Milan out of 36, Mangal Dosha, house overlays), a business's founding chart (Tara, lord friendship, where its planets land), the next New or Full Moon, or a year (Varshaphala: year Lagna, Muntha, year Moon). `POST /api/partner` returns the calculation; `POST /api/partner-reading` writes the reading from those facts only. The logic lives in `shared/astro/systems/vedic.js` (`partner`); other systems can add their own `partner` module later. For a person partner, good days are not shown on the page: they come up only when someone asks about timing in the pairing chat ("which days are good for us?", "when should we move in?"). The server then works out the next 30–90 days for time together, important conversations or starting something together (from the wording): Tara and Chandra Bala for both (Chandrashtama for either rules a day out), Rikta tithis and Amavasya, the weekday, and for beginnings the classical marriage nakshatras, Venus/Jupiter combustion and Mercury retrograde. It's a simplified muhurta read at midday in the asker's timezone (no Lagna shuddhi). Asking about a specific date ("is the 14th auspicious?", "14 Feb", "14/2" (day first), "2027-02-14", "this Saturday", "tomorrow", "the weekend") checks each one for both people. Otherwise the chat is told not to suggest dates. Scoring uses the common North Indian Vashya, Yoni and Gana tables; where a rule depends on bride/groom roles and none is chosen, both directions are averaged.

## How it works

- **Server** (`server/`, Express): holds the Anthropic API key, generates the seed (timestamp + ANU quantum noise, with hardware entropy as fallback), casts the reading and asks Claude to interpret it.
- **Client** (`src/`, React + Vite): the splash screen, the reading, the follow-up chat, crisis resources, and the About/Terms/Privacy pages (at `/about`, `/terms`, `/privacy`).
- **Shared** (`shared/`): the casting engine used by both sides, the crisis keywords, and the chart engine (`shared/astro/`).
- **Charts** (`server/astro.js`): the server calculates and renders every chart from the birth details, so the free limit can't be bypassed. Each system is loaded into its own isolated instance of the engine. Routes: `GET /api/places?q=` (birth place search over 111k GeoNames places), `GET /api/systems`, `POST /api/chart`. Visitors who aren't paying can open `FREE_CHARTS_PER_DAY` (2) different people per IP per day. One person's birth details open every system and count once; reopening them doesn't count again.

**Numerology** (`shared/astro/systems/numerology.js`, Pythagorean) works from the full name at birth (`birthName`, required, up to 100 characters) and the birth date; the time and place are optional (without a place, "today" for the personal cycles is read in UTC). It shows the core numbers (life path, expression, soul urge, personality, birthday, maturity, and the current name if it differs), the letters of the name, the balance of numbers 1–9 with karmic lessons, hidden passion and karmic debts, the four pinnacles and challenges, and the personal year, month and day with the next 7 days. Master numbers 11, 22 and 33 are kept; Y counts as a vowel when no other vowel is next to it. AI prompts get only the numbers and the birth date, never the birth name. IPs are held only as keyed hashes and reset daily.

The client only ever sends the **seed** back. The server rebuilds the reading from it, so a client can't get arbitrary content into the prompts, and the API key never reaches the browser. The three interpretations (I Ching, Tarot, synthesis) run in parallel and return structured JSON.

Nothing is stored unless someone creates an account (see below).

**What readings cost.** There are no free accounts and no ads: signed out (or signed in without paying) is the free tier. It gets `GUEST_READINGS_PER_DAY` (2, per IP) new readings a day, written by the fast model, and one question to the oracle about each reading. Paying is a $5 **bundle** of 20 credits that never expire (a reading costs 4, a question 1) or **Premium** ($20/month or $180/year: `PREMIUM_READINGS_PER_MONTH` readings and `PREMIUM_QUESTIONS_PER_MONTH` questions each calendar month, then credits). Anything paid uses the main (deepest) model. A chart's AI reading or a partner reading counts as one reading, once a month per chart or pairing; every chat message is a question. Saving charts and chats needs Premium or a bought bundle. Each I Ching interpretation depends only on the hexagram and its changing lines, so it's written once and reused. Rate limiting is an in-memory, per-IP counter (`RATE_LIMIT_PER_10MIN`, 40 by default).

## Running locally

Requires Node 22+.

```bash
cp .env.example .env      # add your ANTHROPIC_API_KEY
npm install
npm run dev               # API on :8787, app on http://localhost:5173
```

## Production

```bash
npm run build
npm start                 # serves the app and API on $PORT (8787 by default)
```

Or use Docker:

```bash
docker build -t divinaity .
docker run -p 8787:8787 -e ANTHROPIC_API_KEY=sk-ant-... divinaity
```

Limits are counted by each visitor's own address. On Render that needs no setting: the server reads it from the header Render's edge writes, and says so in the log once after each start. Behind any other reverse proxies or load balancers, set `TRUST_PROXY` to how many there are: too low and all visitors share one allowance, too high and an address can be made up. The rate limiter keeps its counts in memory, so if you run several instances, enforce limits at the proxy instead.

## Configuration

| Variable | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | (required) | |
| `ANTHROPIC_MODEL` | `claude-opus-5-5` | |
| `ORACLE_EFFORT` | `low` | `low`–`max`. Higher is slower and costs more. |
| `ANU_API_KEY` | (unset) | Key for ANU's quantum API. Without it, the app tries ANU's legacy endpoint and then falls back to `crypto`. |
| `PORT` | `8787` | |
| `RATE_LIMIT_PER_10MIN` | `40` | Interpret and chat requests per IP |
| `GUEST_READINGS_PER_DAY` | `2` | Free readings a day per IP (anyone not paying) |
| `FREE_READINGS_FAST` | on | Free readings and free questions use `ANTHROPIC_QUICK_MODEL`. Set to `0` to use the main model |
| `PREMIUM_READINGS_PER_MONTH` | `100` | Readings included in Premium each calendar month |
| `PREMIUM_QUESTIONS_PER_MONTH` | `300` | Questions included in Premium each calendar month |
| `TRUST_PROXY` | (unset) | How many proxies stand in front of the app: `1` for one. Not needed on Render |
| `FREE_CHARTS_PER_DAY` | `2` | Different people (birth details) each IP may open per UTC day, each in every system |
| `SUPABASE_URL` | (unset) | Turns accounts on, with the two keys below |
| `SUPABASE_ANON_KEY` | (unset) | Public key the browser uses to sign in |
| `SUPABASE_SERVICE_ROLE_KEY` | (unset) | Secret; server only |
| `FREE_LIMIT_SECRET` | (random per start) | Key for hashing IPs in the free chart count |
| `CHART_ENCRYPTION_KEY` | (none: saved charts unencrypted, with a warning) | 32 random bytes, base64 (`openssl rand -base64 32`). Encrypts saved charts. **Keep a copy: losing it makes saved charts unreadable** |
| `CHART_ENCRYPTION_OLD_KEYS` | (none) | Earlier keys, comma-separated, still accepted for reading after a key change |
| `TURNSTILE_SITE_KEY` | (none: no bot check) | Cloudflare Turnstile site key for sign-up/sign-in; also turn on CAPTCHA protection in Supabase with the secret key |
| `COMP_EMAILS` | (none) | Comma-separated emails whose accounts get the paid plan without paying (owner, testers) |
| `PAID_PREVIEW` | on | Set to `0` to close the paid preview at `/preview` |
| `PREVIEW_PASSWORD` | (none: preview locked) | Password for the paid preview. Changing it signs everyone out of the preview |
| `PREVIEW_CHAT_PER_10MIN` | `20` | Chat messages per IP in the preview |
| `EXPLAIN_PER_10MIN` | `60` | Chart explanations and reading sections per IP (paid and preview) |
| `ANTHROPIC_QUICK_MODEL` | `claude-haiku-5-5` | Fast model for picking chart facts and polishing linked replies |
| `LINKED_TIME_BUDGET_MS` | `25000` | After this long, a linked reply skips the polish step so it finishes before host time limits |
| `STRIPE_SECRET_KEY` | (unset) | Turns payments on |
| `STRIPE_WEBHOOK_SECRET` | (unset) | Signing secret of the webhook endpoint |
| `PUBLIC_URL` | (request host) | The site's public address, for Stripe's return links |
| `STRIPE_PRICE_MONTHLY` / `_YEARLY` / `_BUNDLE` | (lookup keys) | Use specific price IDs instead of the lookup keys |

If a request is declined on policy grounds, it's automatically retried on Anthropic's recommended fallback model (`fallbacks: "default"`).

## Accounts (Supabase)

Accounts are optional: drawing and free charts work without them. With Supabase configured, people can sign up with email and password or use a magic link, reset their password, and (with Premium or a bundle) save two charts.

1. Create a Supabase project and run the files in `supabase/migrations/` in order (0001 to 0010) in the SQL editor. 0004 lets saved charts use Numerology; 0005 adds free-account allowances and kept readings; 0006 keeps paid accounts' chart and partner chats; 0007 counts preview usage; 0008 adds credits for bundles; 0009 keeps bought personal years; 0010 keeps years bought without an account.
2. In **Authentication → URL Configuration**, set the Site URL to your domain and add `https://<your-domain>/account` to the redirect URLs. Sign-in links, confirmations and password resets land there.
3. In **Authentication → Providers → Email**, keep email confirmation on, set the minimum password length to 8 and turn on leaked-password protection.
4. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and `FREE_LIMIT_SECRET` on the server.

The browser gets only the anon key (from `GET /api/config`) and uses it just to sign in. Every read and write of profiles, saved charts and free-tier usage goes through this server with the service-role key, which checks the plan; row-level security blocks direct writes. Plans are set in `profiles.plan` (`free` or `paid`); Stripe will update it in the next phase.

Routes: `GET /api/me`, `PUT /api/charts/:slot` (Premium or bundle buyers, slots 1–2), `DELETE /api/charts/:slot`. They skip the free daily chart limit.

## Paid chart features

Paid accounts (and the preview) get, on every chart: a **chart guide** side panel where each placement, centre, house or graha has *Explain →* and each section has an overview; a four-part **reading** of the chart against today's sky; and **chat** about the chart. Routes: `POST /api/chart-explain` `{chart, tab, item | "overview"}`, `POST /api/chart-reading` `{chart, section, technical}`, `POST /api/chart-chat` `{chart, history}`. The server recalculates the chart from the birth details and builds each prompt from that one item's or section's data (the same prompts as the standalone pages), so no reading sees another. Identical prompts within an hour reuse the answer.

The browser keeps the latest reading, the chart on screen, chats and explanations in session storage for the tab, so leaving a page or refreshing doesn't lose them.

## Payments (Stripe)

Premium is US$20/month or US$180/year; a bundle is US$5 for 20 credits. Stripe handles checkout, card details, renewals and cancellations; the webhook is the only thing that turns the paid plan on or off.

1. Run `supabase/migrations/0003_billing.sql`.
2. With a **test** key first: `STRIPE_SECRET_KEY=sk_test_... PUBLIC_URL=https://your-site npm run stripe:setup`. It creates the products and prices (lookup keys `divinatey_monthly`, `divinatey_yearly`, `divinaity_bundle`), a billing portal (switch monthly/yearly, update card, cancel at period end, invoices) and the webhook endpoint, and prints `STRIPE_WEBHOOK_SECRET`. It's safe to run again.
3. Set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and `PUBLIC_URL` on the server. Try a test card (4242 4242 4242 4242) end to end.
4. To launch: run the setup again with the live key, set the live key and live webhook secret, and set `PAID_PREVIEW=0`.

Routes: `POST /api/billing/checkout` `{kind: monthly | yearly | bundle, returnPath}`, `POST /api/billing/portal`, `POST /api/stripe/webhook` (signature-checked, each event applied once). The plan stays on while Stripe retries a failed renewal (`past_due`) and turns off when the subscription ends. The webhook reads the subscription from Stripe each time, so late or repeated events can't change the plan wrongly. A paid bundle adds 20 credits to the account.

The webhook needs these events: `checkout.session.completed`, `checkout.session.async_payment_succeeded` (bundles paid by a slow method, such as a bank debit), `customer.subscription.created`, `customer.subscription.updated` and `customer.subscription.deleted`. Running the setup script again adds any that are missing.

## Linking charts to the divination chat (paid)

Under a reading, paid accounts (and the preview) have a **Bring in my charts** button. It opens a side panel where they choose charts; the panel asks only for what the ticked charts need, pre-filled from the chart on screen or a saved chart, and shows coordinates only when Natal or Vedic is ticked. From then on each message is answered in four steps on the server:

1. **Retrieve**: the linked charts are recalculated from the birth details and turned into short fact cards (placements plus today's transits); a fast model picks the 3–6 that bear on the message.
2. **Make sense**: private notes on how the draw and those facts fit together.
3. **Insight**: the reply, in plain words, with at most one explained term.
4. **Polish**: a fast model edits for clarity, jargon and length.

The fast-model steps are optional: if the key can't use the fast model it falls back to the main one; if picking facts fails, a default set is used (core placements plus current transits); if polishing fails or time runs short, the draft is sent. Step timings are logged as `Linked chat steps (ms)`.

Changing the linked charts (adding, removing, editing or unlinking) re-answers the latest question with the new set, marked "↻ updated with your charts". The reply shows a light *drew on* line in plain words, e.g. "how you make decisions (Human Design)". Only chart data goes in, never text from an earlier reading. Each draw asked with linked charts uses one of the week's `LINKED_QUESTIONS_PER_WEEK` (5) questions; follow-ups on the same draw are free, and the preview is unlimited. Run `supabase/migrations/0002_linked_questions.sql` for the weekly count.

## Paid preview

Until payments are switched on, every paid feature is open under `/preview` to anyone with the preview password, set in `PREVIEW_PASSWORD` on the server. There's no default (this repository is public), so until it's set the preview can't be opened. The password is exchanged at `POST /api/preview/unlock` for a signed token that lasts 30 days in that browser; without it, preview requests get `401 preview_locked` and the page shows the password screen. Every preview use is counted per day and feature (readings, chats, charts, explanations, partner readings, correct and wrong passwords, and devices) in the `preview_usage` table (run `supabase/migrations/0007_preview_usage.sql`; without Supabase the counts are in memory). See them at `/preview/usage`, which also needs the password.

Under `/preview` (for example `/preview/natal`): no daily chart limit, chat with the oracle without an account, and saving charts when signed in. The main site stays on the free tier. The app sends an `X-Paid-Preview: 1` header from `/preview` pages and the server honours it while `PAID_PREVIEW` isn't `0`. Preview chat has its own per-IP limit (`PREVIEW_CHAT_PER_10MIN`, 20). If accounts are on, add `https://<your-domain>/preview/account` to Supabase's redirect URLs too.

Set `PAID_PREVIEW=0` to close the preview once Stripe is live.

## Forecast (unlisted test pages)

`/forecast/2027` is the year and `/forecast/2027/03` a month inside it. There are forecasts for 2026 and 2027; a year that's over is no longer offered (`src/forecast-years.js`). `/forecast` shows this year, or the coming one from December. It's the same for every visitor and uses no birth details. The homepage doesn't link to it (only to a person's own year, which links back here) and the server sends `X-Robots-Tag: noindex, nofollow`, but anyone with the address can open it.

Six systems feed it: Western, Vedic and Chinese astrology, Human Design, Gene Keys and numerology. Chinese astrology (`shared/astro/systems/chinese.js`) exists only for these pages; it isn't a birth-chart system.

- **Facts are calculated.** Each system has a `month` module in `shared/astro/systems/` with `events`, `read` (a month) and `year`. It maps its own symbols to at most two of ten fixed themes, runs on its own and never sees the other systems. `npm run forecast:facts -- 2026 2027` writes `shared/forecast/<year>.facts.json`.
- **The year isn't a sum of its months.** `year` reads only what moves slowly enough to colour a whole year: slow planets' signs and aspects, eclipses, the year's animal and element, the longest-open channels, the universal year number. The months are used to show when each theme peaks. Turning points and chapters are picked by rule in `compute.mjs` and `shared/forecast/compare.js`.
- **Agreement is counted**, in `shared/forecast/compare.js`. Human Design and Gene Keys read the same 64 gates, so together they're one voice: six systems, five voices.
- **Words are written ahead of time**, in `shared/forecast/<year>.text.json`, so visits cost nothing. `shared/forecast/check.js` rejects text that names something missing from its system's facts, states a date (dates depend on the visitor's time zone, so the page lists them), or claims how many systems agree.
- **Later years:** `npm run forecast:write -- 2028` writes a year's months and then its year page with Claude (about 90 API calls) using `ANTHROPIC_API_KEY`. It saves as it goes, skips parts already written unless you add `--force`, and the page picks up the new year at the next build.

After changing a `month` module, run `forecast:facts` again; the tests compare the stored facts with a fresh calculation.

### One person's year (preview only)

`/preview/forecast/you` reads the same six systems against one person's birth details. Outside the preview the page isn't there and its routes answer 404. On the site it's `/forecast/you/2027`: a one-off US$3 per person and year, with no credits, switched on with `YEAR_SALES=1`. The homepage links to it unless it's switched off.

- **Free part, no AI:** the main theme, the twelve-month chart, two turning points and whether the year is quieter or fuller than most. `POST /api/personal-forecast`.
- **Full year, written by Claude:** six calls that each see one system, then one for the combined parts. It takes longer than a request should, so `POST /api/personal-forecast/write` starts it and the page asks after it. Finished years are kept in memory for a day and lost when the server restarts. Each one logs its token counts, so its cost can be worked out.
- **Buying one** (`YEAR_SALES=1`, after running `supabase/migrations/0009_personal_years.sql`): signed in, 18 and over. `POST /api/personal-years` keeps the birth details as an unpaid order and returns Stripe's page; the price is set in `server/billing.js`, so nothing has to be created in Stripe. Stripe's webhook marks it paid and starts the writing. The return page also asks Stripe directly, in case the webhook is late. `GET /api/personal-years/:key` follows it, and restarts the writing if the server restarted part-way. Birth details and finished years are sealed with `CHART_ENCRYPTION_KEY`. With sales switched off, years already bought still open.
- **Buying without an account** (after `supabase/migrations/0010_guest_years.sql`; until then the page asks people to sign up first): one press to Stripe and back. `POST /api/guest-years` keeps an unpaid order and returns Stripe's page; `GET /api/guest-years/:code` takes Stripe's checkout id straight after paying, then the private link's code (`id.signature`, signed with `FREE_LIMIT_SECRET`). The code sits after the `#` in the link, so it isn't logged. Changing `FREE_LIMIT_SECRET` breaks every private link already given out. `DELETE` removes the year.
- **The purchase email** (`server/year-mail.js`): sent with Resend when `RESEND_API_KEY` and `MAIL_FROM` (e.g. `Divinaity <hello@divinaity.com>`) are set; replies go to `MAIL_REPLY_TO` or hello@madehappen.com. One for each order, once the year is written, to the address given to Stripe. Without the two settings nothing is sent and the page doesn't mention email. `POST /api/guest-years/:code/email` sends it again, three times a day for each order.
- **Step counts:** `POST /api/year-step` adds one to a daily total for a step (`view`, `free`, `buy`, `paid`) and the ad it came from (`utm_content=div-1` to `div-9`), in `preview_usage`. Totals are on `/preview/usage`. `?me=on` leaves a browser out.
- **Calculated in** `server/personal-forecast.js`, from each system's `month.personal`. The Vedic Muntha is left out because it always matches the Western profected house, which would look like two systems agreeing.
- **Birth time unknown:** the day is read at its start, middle and end, and only what's the same each time is used.
- **Checked** by `checkPersonalSystem` and `checkPersonalSummary` in `shared/forecast/check.js`: nothing outside that system's facts, no illness, death, divorce and the like, and nothing romantic for under-18s. Claude is never sent a name, birth date, time or place.
- `PERSONAL_FORECASTS_PER_10MIN` (default 8) limits how many can be started from one address.

## Standalone chart pages

`npm run astro:pages` writes each chart system as a single offline HTML file to `astro-pages/` (and claude.ai artifact versions to `astro-pages/artifact/`). `scripts/astro/build-cities.mjs` regenerates the place list.

## Tests

```bash
npm test
```

Unit tests cover the casting engine. Server tests run the real server against a mock Anthropic API.
