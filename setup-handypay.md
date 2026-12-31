> **Update:** with the Sweet Solace integration, the **Memorial Shop** now
> creates all payment sessions centrally. This site's own function is still
> needed for **verifying** payments when a buyer returns (Part B below) —
> but you no longer need to point a HandyPay webhook at this site. See
> `README-DEPLOY.md` in this folder for the full picture.

# HandyPay Setup Guide — Memorial Sanctuary Hall

This guide adds the **server-side HandyPay bridge** to your site. No coding
knowledge is needed — it is copy-paste work in GitHub and a few clicks in
Netlify. Follow Parts A, B and C in order. Part D is optional.

**What this fixes:** when a visitor buys several of the same emblem, the
HandyPay payment page will now show the *exact multiplied total*
(quantity x unit price) instead of the single-item price of the old static
payment link. The app already does everything else (order records, ledger,
placing the emblems) — this only replaces the "where the money is collected"
part.

**Files being added to your repo** (3 files, 2 of them are required):

| File in your repo | Required? | What it is |
|---|---|---|
| `netlify/functions/handypay.js` | YES | The server-side payment bridge (keeps your HandyPay secret key safe on the server) |
| `netlify.toml` | YES | Tells Netlify the `netlify/functions` folder exists |
| `SETUP-HANDYPAY.md` | optional | This guide, kept in the repo for reference |

---

## Part A — Add the files on GitHub

1. Open your repo on github.com (the one that only contains your index file).
2. Click **Add file** (top right of the file list), then **Create new file**.
3. In the *filename* box, type exactly (the `/` characters automatically
   create the folders):

   ```
   netlify/functions/handypay.js
   ```

4. Open the file `handypay.js` you received from me, select all, copy, and
   paste it into the big editing box.
5. Scroll down and click **Commit changes** (leave the default commit
   message, or type "Add HandyPay function").
6. Click **Add file → Create new file** again. This time the filename is:

   ```
   netlify.toml
   ```

   (no folders — it goes in the repo root, next to your index file). Paste
   the contents of the `netlify.toml` file you received, and **Commit
   changes**.
7. Optional but recommended: repeat the same way for `SETUP-HANDYPAY.md`
   (repo root, next to index).

Netlify will notice the new files and start a deploy by itself. That is fine
— continue with Part B right away.

## Part B — Give Netlify your HandyPay secret key

1. Get your **secret key** from your HandyPay dashboard (look for API Keys /
   Developers; it starts with `hp_test_` for the sandbox or `hp_live_` for
   real money). Copy the whole key.
2. In Netlify, open your site, then click **Site configuration** (left
   sidebar) → **Environment variables**.
3. Click **Add a variable** → *Create a new variable*.
   - Key: `HANDYPAY_API_KEY`
   - Value: paste your `hp_...` key
4. Click **Save**.
5. Environment variables only apply to *new* deploys, so trigger one:
   left sidebar **Deploys** → **Trigger deploy** → **Deploy site**.
6. Wait until the deploy shows **Published** (a few minutes).

## Part C — Test it

1. **Ping test.** Open this address in your browser:

   ```
   https://sweetsolace-memorial-garden-halls.netlify.app/.netlify/functions/handypay?action=ping
   ```

   You should see text like:

   ```json
   {"ok":true,"service":"handypay-sessions","keyConfigured":true,"mode":"sandbox"}
   ```

   (Type it carefully — the domain ends in `.netlify.app` and the path is
   `/.netlify/functions/`. A DNS error means the URL is mistyped; a Netlify
   "Page not found" means Part A did not deploy — see Troubleshooting.)

2. **Small purchase test.** Open your hall, go to the Shop, pick an emblem,
   set quantity to **2**, choose HandyPay checkout. You should land on the
   HandyPay payment page showing the **2 x price total**. On the sandbox
   (`hp_test_`) key nothing is really charged — pay with the test card
   details shown by HandyPay.
3. **Return test.** After paying, the hosted page sends you back to your
   hall. The app verifies the payment and records the order automatically —
   the emblems appear and each one gets its own ledger row, same as before.

If everything works, you can switch to real money later by replacing the
`HANDYPAY_API_KEY` value with your `hp_live_...` key and redeploying.

## Part D — Webhooks (optional, can be skipped)

Webhooks let HandyPay *push* payment notifications to your site. Your app
does not strictly need them (it re-checks every payment when the buyer
returns), but they are nice for monitoring and dispute handling.

1. In Netlify → **Site configuration → Environment variables → Add a
   variable**:
   - Key: `HANDYPAY_ADMIN_TOKEN`
   - Value: `f6ba244bd1fe9449de09148a08663e22`
2. **Deploys → Trigger deploy → Deploy site**, wait for **Published**.
3. Open this address in your browser (one-time action):

   ```
   https://sweetsolace-memorial-garden-halls.netlify.app/.netlify/functions/handypay?action=register-webhook&token=f6ba244bd1fe9449de09148a08663e22
   ```

   HandyPay will respond with a JSON that contains a `"secret"` starting
   with `whsec_`. **Copy it — it is shown only this once.**
4. Add one more environment variable:
   - Key: `HANDYPAY_WEBHOOK_SECRET`
   - Value: the `whsec_...` you just copied
5. **Deploys → Trigger deploy → Deploy site** one final time.

---

## Troubleshooting

| What you see | What it means / what to do |
|---|---|
| Browser: "This site can't be reached / DNS_PROBE_FINISHED_NXDOMAIN" | The URL is mistyped. It must be `...netlify.app/.netlify/functions/handypay?action=ping` — note `.app` at the end of the domain and `/.netlify/functions/` (not `/.app.netlify/`). |
| Ping shows Netlify "Page not found" | The function did not deploy. Check in GitHub that the file is exactly `netlify/functions/handypay.js` in the **repo root** (not inside another folder). Then in Netlify open **Deploys** → latest deploy → the log should mention `handypay` under Functions. Commit any missing file and redeploy. |
| Ping shows `"keyConfigured":false` | The environment variable was saved after the last deploy. Redeploy (Part B step 5). |
| Error mentioning `401` or "Invalid API key" | The key value is wrong or was pasted with spaces. Re-copy it from the HandyPay dashboard and save, then redeploy. |
| App says "HandyPay sessions unavailable ... using link fallback" | The app could not reach the function and quietly used the old static link, so buying still works. Run the ping test to see why. |
| The hosted page total looks wrong for quantity 2+ | Tell me — it would mean HandyPay prices line items as totals rather than per unit; it is a one-line change on my side. |

## What stays the same

- Your static payment links keep working as a fallback if the server bridge
  is ever unavailable.
- Order records, the ledger, quantity limits (1–99), and guest vs owner
  behavior are unchanged.
- Your HandyPay key never appears in the browser — only the server function
  holds it.
