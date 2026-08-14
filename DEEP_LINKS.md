# Deep links — App Links (Android) & Universal Links (iOS)

Goal: `https://sonthillu.com/property/abc` opens the Sonthillu app when it's
installed, and the website when it isn't. Same link either way — nothing
special to share.

No app code is needed for this. Expo Router already maps URL paths to files, so
`/property/abc` resolves to `app/property/[id].tsx` whether it arrives as
`sonthillu://property/abc` or as an https link. What's missing is the two
verification files the operating systems fetch from the domain.

---

## 1. Android — `assetlinks.json`

**File:** `web/public/.well-known/assetlinks.json` (already committed, one
placeholder to fill).

Get the fingerprint from **Play Console → your app → Test and release → Setup →
App signing**, and copy the **SHA-256 certificate fingerprint** under *App
signing key certificate* — not the upload key. Paste it in place of
`REPLACE_WITH_PLAY_APP_SIGNING_SHA256`.

Before the app is on Play, you can test with the local debug key:

```bash
keytool -list -v -keystore ~/.android/debug.keystore \
  -alias androiddebugkey -storepass android -keypass android | grep SHA256
```

Both fingerprints can live in the array at once — useful while testing.

Verify once deployed:

```bash
curl -s https://sonthillu.com/.well-known/assetlinks.json | head
```

Google's checker: <https://developers.google.com/digital-asset-links/tools/generator>

On device, after installing: **Settings → Apps → Sonthillu → Open by default**
should show sonthillu.com as verified. `autoVerify: true` is already set in
`app.json`.

## 2. iOS — `apple-app-site-association`

**File:** `web/public/.well-known/apple-app-site-association` (note: **no file
extension** — Apple requires exactly this name).

Replace `REPLACE_WITH_TEAM_ID` with your Apple Developer Team ID (Membership
page in the developer portal, or the prefix shown on the App ID). The result
looks like `A1B2C3D4E5.com.sonthillu.app`.

Requirements Apple enforces, all easy to get wrong:

- Served over **HTTPS with a valid certificate**
- **No redirects** — not even http→https or apex→www
- `Content-Type: application/json`
- No `.json` extension on the file

Check with:

```bash
curl -sI https://sonthillu.com/.well-known/apple-app-site-association
```

You want `200` and `content-type: application/json`. Apple's own validator:
<https://app-site-association.cdn-apple.com/a/v1/sonthillu.com> (populated a few
hours after the file goes live).

`associatedDomains` is already declared in `app.json`, but the entitlement only
takes effect in a **native build** — it does nothing in Expo Go.

## 3. Serving the files

Vite copies `web/public/.well-known/` into `dist/` verbatim. After a build,
confirm the dot-directory actually made it:

```bash
ls -la web/dist/.well-known
```

If nginx sits in front, the extensionless AASA file needs an explicit type, and
the SPA fallback must not swallow either file:

```nginx
location = /.well-known/apple-app-site-association {
    default_type application/json;
    add_header Cache-Control "public, max-age=3600";
}

location = /.well-known/assetlinks.json {
    default_type application/json;
}

location / {
    try_files $uri $uri/ /index.html;   # real files win, so the above are safe
}
```

## 4. Testing

Android:

```bash
adb shell am start -a android.intent.action.VIEW \
  -d "https://sonthillu.com/property/<some-id>"
```

iOS — links typed into Safari's address bar deliberately **don't** trigger
Universal Links. Tap one from Notes or Messages instead.

Custom scheme (works without any of the above, useful to isolate problems):

```bash
npx uri-scheme open "sonthillu://property/<some-id>" --ios
npx uri-scheme open "sonthillu://property/<some-id>" --android
```

## 5. Order of operations

1. Fill the Team ID → deploy → verify the AASA URL responds correctly
2. Publish to Play → copy the App Signing SHA-256 → deploy → verify assetlinks
3. `npx expo prebuild --clean` and rebuild both apps so the entitlements and
   intent filters are baked in
4. Set `IOS_APP_ID` / `ANDROID_PUBLISHED` in `web/src/lib/appLinks.ts` so the
   install banner starts pointing at the real stores
