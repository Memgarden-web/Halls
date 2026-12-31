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
