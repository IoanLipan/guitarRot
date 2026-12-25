# guitarRot Plus: stores and paywall, step by step

The code is ready and **switched off**. Nothing here changes the live app until step 6.
Everything uses the **Underdog Labs S.R.L.** accounts (Apple Developer, App Store Connect,
Play Console) and `guitar.rot@proton.me`.

## TLDR

1. **Agreements and bank details** in both stores. Start here: approval can take days.
2. **Create the app** in both stores.
3. **Create the three products** in both stores.
4. **RevenueCat** (one account): connect both stores, one entitlement, one offering.
5. **Paste two keys**, build, test with a sandbox purchase.
6. **Submit** both apps. Then switch Plus on for the website.

Your time is roughly one evening of forms, then waiting for the stores.

## What is free and what is Plus

| Free | Plus |
|---|---|
| Tuner, feed, explore, free practice, leaderboard, account | |
| Lessons in units 1 and 2, on each instrument | Every later lesson |
| Easy songs | Medium and hard songs |
| Easy and medium quiz | Hard quiz |
| Each instrument's default tone | All other tones |

Lessons already finished, songs already played and the tone in use never lock. Change the split
in [`src/plus/gate.ts`](../src/plus/gate.ts).

## Products (use these ids exactly)

| Plan | Price | App Store | Google Play |
|---|---|---|---|
| Yearly, 7 days free | 29.99 | auto-renewable subscription `plus_annual` | subscription `guitarrot_plus`, base plan `annual`, with a 7-day free trial offer |
| Monthly | 4.99 | auto-renewable subscription `plus_monthly` | subscription `guitarrot_plus`, base plan `monthly` |
| Lifetime | 49.99 | non-consumable `plus_lifetime` | one-time product `plus_lifetime` |

The app shows whatever price the store returns, so prices can change without an app update.

## 1. Agreements and money

- [ ] App Store Connect > **Business**: the Paid Apps agreement is active, with bank account and tax forms. CeFacem may have done this already.
- [ ] Apply for Apple's **Small Business Program** (15% instead of 30%): developer.apple.com/app-store/small-business-program.
- [ ] Play Console > **Payments profile** linked, with bank account. Enrol in the **15% service fee tier** if CeFacem has not.
- [ ] Firebase > **Upgrade to Blaze**, with budget alerts at $10, $50 and $100. The website part of Plus needs it.

## 2. Create the apps

- [ ] **Apple:** App ID `com.guitarrot.app` with *Sign in with Apple* and *In-App Purchase*; the Sign in with Apple key; then the App Store Connect record. Details: [`IOS.md`](IOS.md#manual-steps-only-a-person-can-do) and [`ACCOUNTS.md`](ACCOUNTS.md#apple-sign-in-optional).
- [ ] **Google:** Play Console > Create app. Listing, privacy answers and rating: [`store/listing.md`](../store/listing.md) and [`ACCOUNTS.md`](ACCOUNTS.md#play-console-data-safety-answers).
- [ ] Upload a first build to Play's **Internal testing**. Google lets you create products only after a build with billing is uploaded.
- [ ] Play Console > App signing: send Claude the **app signing key** SHA-1 and SHA-256. Google sign-in fails in the Play build without them.

## 3. Create the products

- [ ] **App Store Connect** > the app > Subscriptions: group `guitarRot Plus`, then `plus_annual` (introductory offer: free, 7 days) and `plus_monthly`. In-App Purchases: `plus_lifetime`. Each needs a name, a description and a review screenshot of the paywall.
- [ ] **Play Console** > Monetise: subscription `guitarrot_plus` with base plans `annual` and `monthly` (auto-renewing), a 7-day free trial offer on `annual`, and the one-time product `plus_lifetime`. Activate all of them.

## 4. RevenueCat

- [ ] Sign up at app.revenuecat.com with `guitar.rot@proton.me`; project `guitarRot`; accept the DPA.
- [ ] Add the **App Store** app (`com.guitarrot.app`): upload an *In-App Purchase key* from App Store Connect > Users and Access > Integrations. Purchases are not recorded without it.
- [ ] Add the **Play Store** app (`com.guitarrot.app`): upload the service account JSON ([RevenueCat's guide](https://www.revenuecat.com/docs/service-credentials/creating-play-service-credentials)). Do this early: **Google can take up to 36 hours to accept it.**
- [ ] Products: import all of them. Entitlement: identifier **`plus`**, attach every product.
- [ ] Offering `default`, set as current, with the packages **Annual**, **Monthly** and **Lifetime**.

## 5. Keys, build, test

- [ ] RevenueCat > API keys: put the two public SDK keys in `.env.local`:

  ```
  VITE_PAYWALL=1
  VITE_REVENUECAT_IOS_KEY=appl_...
  VITE_REVENUECAT_ANDROID_KEY=goog_...
  ```

  Use the `appl_` and `goog_` keys. A Test Store key (`test_`) crashes release builds on purpose.
- [ ] Android: `scripts/release-android.sh`, upload the `.aab` to Internal testing, add yourself under *License testing*, install from Play. A sideloaded APK cannot buy.
- [ ] iPhone: archive in Xcode, upload, install from TestFlight ([`IOS.md`](IOS.md)).
- [ ] On each phone: open a locked lesson; buy yearly; it unlocks; close and reopen; Restore on a second phone; cancel; sign in to the same account on both.

To look at the paywall in a browser first, with made-up plans:

```bash
VITE_PAYWALL=demo npm run dev
```

## 6. Go live

- [ ] Merge this pull request. The website stays free: its build has no `VITE_PAYWALL`.
- [ ] Set today's date as "Effective" in `public/terms.html` and `public/privacy.html`, after the lawyer's read.
- [ ] Submit the iPhone app. Apple reviews the first products **together with** an app version: attach all three on the version page.
- [ ] Promote the Android build to Production.
- [ ] Point "Get the Android app" at the Play Store ([`src/app/links.ts`](../src/app/links.ts)). It offers a GitHub APK today, and that one cannot sell Plus.

### Then the website (optional, any time later)

People who bought Plus in the app get it on guitar-rot.com when they sign in. RevenueCat's
Firebase function writes it onto their account:

- [ ] RevenueCat > Integrations > Firebase > **Generate shared secret**.
- [ ] Update the Firebase CLI (15.32 or newer), then from this folder:

  ```bash
  firebase functions:kits:install --package @revenuecat/firestore-revenuecat-purchases --project guitarrot-a27b5
  ```

  Answers: name as offered; instance `revenuecat`; `LOCATION` and default region `europe-west1`;
  both collections **empty**; `SET_CUSTOM_CLAIMS` **ENABLED**; paste the secret.

  ```bash
  firebase deploy --only functions:revenuecat --project guitarrot-a27b5
  ```

- [ ] Paste the function's address in RevenueCat > Integrations > Firebase > **Webhook URL**.
- [ ] Grant yourself a promotional `plus` in RevenueCat and check it reaches your account on the web.
- [ ] Vercel > Environment Variables: `VITE_PAYWALL=1`, then redeploy. **From then on the website locks the Plus content too.**

Do not use RevenueCat's older *Firebase Extension*: Google shuts Extensions down on 31 March 2027.

## Good to know

- **The repository is public**, and so are all lessons and songs in it. The paywall stops ordinary
  users, not somebody who reads the code. Making the repository private also breaks the GitHub
  APK link, so point that link at the Play Store first.
- **People with the GitHub APK** cannot update to the Play version: it is signed with another key.
  They uninstall and reinstall, and keep their progress only if they have an account.
- **Buying needs no account.** Without one, Plus lives on that store account, and Restore brings it back.
- **Fees:** the stores take 15% in the small business tiers. RevenueCat is free under $2,500 a month, then 1%.
- **Deleting an account does not cancel a subscription.** The app and the terms both say so.
