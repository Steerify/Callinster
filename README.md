# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

## AdMob

Google Mobile Ads is configured through the native config plugin and requires a development
or production build; ads do not run in Expo Go. The Android AdMob app and ad-unit IDs are
configured from the account details supplied for this project. iOS currently uses Google's
test IDs. Before shipping an iOS build with live ads, set `EXPO_PUBLIC_ADMOB_IOS_APP_ID`,
`EXPO_PUBLIC_ADMOB_IOS_APP_OPEN_ID`, `EXPO_PUBLIC_ADMOB_IOS_BANNER_ID`, and
`EXPO_PUBLIC_ADMOB_IOS_REWARDED_ID` to the corresponding iOS IDs from AdMob.

Configure and publish the required privacy/consent messages in the AdMob privacy and
messaging settings. The app requests consent before initializing the SDK and only loads ads
when the consent SDK reports that ads may be requested. Basic users see ads; verified paid
tiers do not.

## Google Play subscriptions

Paid access is granted only after the backend verifies the purchase token with Google Play.
The app does not unlock paid plans from a local plan selection. Contact search remains free.
The following subscription product IDs are expected in Play Console:

| Product ID | Plan | Price |
| --- | --- | --- |
| `callinster_premium_monthly` | Premium monthly | USD $2.99/month |
| `callinster_premium_yearly` | Premium yearly | USD $24.99/year |
| `callinster_elite_monthly` | Elite monthly | USD $5.99/month |
| `callinster_elite_yearly` | Elite yearly | USD $49.99/year |

Create and activate each product with one corresponding base plan (monthly or yearly) and
no additional introductory offers in Play Console. The app displays localized prices and
offers returned by Google Play.

The verification API is in [`billing-api`](./billing-api). Deploy it to Cloud Run with
Node.js 20 or later. Enable the Google Play Android Developer API, attach a Cloud Run
runtime service account, and grant that account the required Play Console permissions to
view subscriptions and orders. Store `CLERK_SECRET_KEY` in Secret Manager and expose it to
the Cloud Run service as a secret; set `GOOGLE_PLAY_PACKAGE_NAME` to `com.callinster`.
Google API access uses the Cloud Run service account's Application Default Credentials.
Never put service-account keys or the Clerk secret in the app, source control, or chat.

The app needs the public HTTPS URL of the deployed API as the EAS environment variable
`EXPO_PUBLIC_BILLING_API_URL`. Configure it for the build environment before building.
Google Play Billing is native and must be tested with an EAS build installed from a Play
Console internal-testing track and a licensed tester account. After the products and API
are configured, create an Android install build with
`eas build --profile preview --platform android`.

### New-member giveaway

The signup offer grants one choice of Premium or Elite for five calendar months with no
payment method and no automatic renewal. The grant is saved in Clerk private user metadata,
not on the client. Set the Cloud Run environment variable `GIVEAWAY_START_AT` to the ISO
timestamp when the campaign begins; accounts created before that timestamp are not eligible.
The first campaign accepts claims through October 29, 2027 (UTC). After that, new windows open
every six months, starting April 29, 2028; each closes at the end of its UTC calendar month.
Only accounts created during an open window may claim, and each account may claim once.
Earlier claims remain active for their full five months. Redeploy the API to apply this schedule.

### Restoring device data

Android app-data backup is enabled, and Expo SecureStore keys are excluded from Android
backup because their encryption key cannot be restored safely. AsyncStorage data (such as
VIPs, favorites, preferences, and schedules) can be restored by Android when the user has
device backup enabled and reinstalls with the same Google account. iOS data follows the
device's iCloud/Finder backup and restore settings. The operating system controls whether a
backup exists; uninstalling the app itself does not preserve sandbox data. Contacts remain
in the phone's Contacts app and are re-read after contacts permission is granted.

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.

## Paystack payments (default provider)

Paid plans use Paystack's hosted checkout. Card details never touch the app; `billing-api` starts the checkout, confirms it with Paystack and stores the plan on the user's Clerk account.

1. In the Paystack dashboard, create 4 plans: Premium monthly/annually and Elite monthly/annually.
2. Deploy `billing-api` (Cloud Run) with these settings. Put the secrets in Secret Manager, never in chat or source control:
   - `CLERK_SECRET_KEY`, `PAYSTACK_SECRET_KEY` (secrets)
   - `PAYSTACK_PLAN_PREMIUM_MONTHLY`, `PAYSTACK_PLAN_PREMIUM_YEARLY`, `PAYSTACK_PLAN_ELITE_MONTHLY`, `PAYSTACK_PLAN_ELITE_YEARLY` (plan codes, `PLN_...`)
   - optional `PUBLIC_BASE_URL` (the service's https URL)
3. In Paystack → Settings → API Keys & Webhooks, set the webhook URL to `<service URL>/v1/paystack/webhook`.
4. Set `EXPO_PUBLIC_BILLING_API_URL=<service URL>` in EAS for the build's environment, then rebuild.

To sell through Google Play Billing instead, build with `EXPO_PUBLIC_PAYMENT_PROVIDER=google-play`. Google Play's Payments policy requires Play Billing for digital subscriptions in apps distributed on Google Play, so use Paystack for builds distributed outside Play (direct APK, other stores) unless your app qualifies for an alternative-billing programme.

AI world context (country news for contacts abroad) uses Gemini with Google Search grounding, about one call per user per day. Set `EXPO_PUBLIC_AI_WORLD_CONTEXT=false` to turn it off.
