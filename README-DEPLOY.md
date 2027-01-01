# Sweet Solace — Memorial Halls & Gardens (Updated)

The 360° Panoramic Collage Studio (Memorial Hall / Extension Garden) and
Pets Paradise, now fully wired into the Sweet Solace family.

## What's new in this update

### Memorial Hall / Extension Garden (`index.html`)
1. **Memorial-aware** — links from the Memorial Wall and the Memorial Plot now
   arrive with `?memorial=<id>&space=hall|garden&cat=<category>&pass=MEM-XXXX`.
   The Hall is tied to that memorial: every visitor of the same memorial
   always lands in the same Hall (a deterministic room id), and saving it
   keeps it permanently linked.
2. **Memorial Host unlock (passcode auto-fill)** — the `?pass=MEM-XXXX`
   passcode (issued by the Wall, shown only to the memorial's owner) is
   verified automatically through the shared memorial function. The owner
   lands already in control: owner shopping (auto-place / basket), credit
   purchases, and full studio editing after signing in as usual.
3. **Payments go through the central Memorial Shop** — every Buy button now
   redirects to the Shop's central checkout page
   (`sweetsolace-shop.netlify.app/checkout.html`) with the emblem, quantity,
   hall key and the buyer's role. The Shop creates the single HandyPay
   payment session for the whole network and sends the buyer straight back
   to this page, where the existing order recording / basket placement /
   ledger flows take over unchanged. (Per-item direct HandyPay links remain
   available as a fallback, but the central path is the default.)

### Pets Paradise (`pets-paradise/index.html`)
1. **Passcode auto-fill** — arriving with `?pass=MEM-XXXX` auto-unlocks
   Creator mode (verified through the shared memorial function); the
   passcode is remembered on the device so returning creators stay
   unlocked. The manual passcode gate now works correctly against the
   shared function as well.
2. **Payments go through the central Memorial Shop** — purchases redirect
   to the Shop's checkout page; the keepsake unlock / Owner Basket
   fulfilment on return is unchanged.

## Deploy (same as before)

Push / drag-and-drop this folder to your
`sweetsolace-memorial-garden-halls` Netlify site. No build command.
Publish directory: `.`

## Environment variables (unchanged)

| Variable | Required | Notes |
|---|---|---|
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` | YES | Already pasted in `index.html` (lines ~1303–1304) for the studio; the functions use the server-side keys below |
| `SUPABASE_SERVICE_ROLE_KEY` | YES | For `netlify/functions/memorial.mjs` |
| `SITE_ADMIN_PASSCODE` | Recommended | Master passcode (defaults to `SOLACE-ADMIN-2026`) |
| `GARDEN_PASSCODE_SECRET` | Recommended | Same shared secret as the Memorial Wall — keeps MEM-XXXX passcodes private |
| `HANDYPAY_API_KEY` | Optional | Only used by this site's own function for verifying returns; the payment session itself is created by the central Shop |
| `MAIN_SITE_URL` | Optional | Defaults to `https://sweetsolace-memorial-garden-1.netlify.app` |

---

## If the Creator passcode from the Wall doesn't work on Pets Paradise / the Hall

The MEM-XXXX passcode is verified by this site's copy of the memorial
service (`netlify/functions/memorial.mjs`). If entering it does nothing:

1. On the **halls** Netlify site, check that these environment variables
   match the Memorial Plot site's values (Site configuration → Environment
   variables):
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (same Supabase project)
   - `GARDEN_PASSCODE_SECRET` (same value as the Memorial Wall)
2. Make sure this package was actually deployed (the older deployed version
   had no passcode support at all on Pets Paradise).
3. As of this update the pages **automatically fall back to the Memorial
   Plot site's service** for verification, so the passcode keeps working
   even while this site's own copy is misconfigured — but fixing the
   environment variables above is still recommended.

With everything configured, arriving from the Memorial Wall / Memorial
Plot with the passcode in the link unlocks Creator/Host mode instantly,
and the passcode is remembered on the device.

---

## How Hall persistence works now

- **Local drafts auto-save** to the creator's device (debounced saves, a
  10-second sweep, and a save on page exit) and **resume automatically** on
  the next visit — no `?room=` link or JSON export needed.
- **Passcode-verified Memorial Hosts publish to Supabase** via the anon key
  with `user_id: null` (verified: the live RLS allows anon insert + update
  on `rooms`). The room id is derived from the memorial, so guests via
  `?room=` or `?memorial=` always land in the same Hall.
- After the first publish ("Create Guest Link"), edits auto-publish to the
  cloud and guests receive them via realtime.
- Plain local creators (no passcode, no Supabase sign-in) keep local drafts
  and are prompted to sign in + claim the Hall to publish for guests.

**Note:** anonymous requests cannot DELETE rooms (RLS) — hall deletion
happens from the Supabase dashboard or a signed-in owner account.
