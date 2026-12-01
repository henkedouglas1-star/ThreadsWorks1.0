# Owner membership in production and preview

The app grants complimentary ContentPaysBundle access to the configured Firebase owner. Both Cloud Run services use the same server-side check. It requires the signed-in Firebase UID to match the configured UID and the current Firebase Admin account record to be enabled with the configured verified email. The grant is independent of Stripe live or test mode. Billing records, account data, products, and usage history stay in their existing collections.

The former implementation used an email-only setting, and separate routes checked it differently. A revision without the setting or with an unavailable Firebase Admin lookup falls back to its normal billing entitlements. A preview configured for Stripe test mode also excludes live subscription records by design. Verify the serving revision and its settings before attributing a live difference to a specific cause.

## Configure both services

1. In [Firebase Authentication Users](https://console.firebase.google.com/project/studio-6594275665-9cb0f/authentication/users), find the account for `henkedouglas1@gmail.com`. Copy its Firebase **User UID** and confirm the account is enabled. The server checks Firebase's **email verified** flag. Use the actual Auth user record for each service if it connects to a different Firebase project.
2. In [Google Cloud Run](https://console.cloud.google.com/run?project=studio-6594275665-9cb0f), identify the existing production service `threadsworks` in **us-west1** and preview service in **us-west2**. The repository's current Firebase rewrite names the preview service `ais-dev-wqabw2zr6tsvgudvy34ugu`. Verify the service name and owning project in the console before editing.
3. For each service, select **Edit & deploy new revision**, select the reviewed image containing this fix, and open the container's **Variables & Secrets** tab. Add both server environment variables below. Preserve the existing billing mode, app configuration, and unrelated variables.

   | Variable | Value |
   | --- | --- |
   | `CONTENTPAYS_FOUNDER_UID` | The Firebase **User UID** copied from the authoritative Authentication account. |
   | `CONTENTPAYS_FOUNDER_EMAIL` | `henkedouglas1@gmail.com` |

4. Confirm each Cloud Run runtime service account has `firebaseauth.users.get` in the Firebase Auth project. Firebase Authentication Viewer (`roles/firebaseauth.viewer`) includes it. Preserve the existing Firestore access and named database. When preview revisions are generated from another deployment source, add the same variables there so future revisions inherit them.
5. Roll out to preview first. Validate the checks below, then roll out to production using the normal release process. Both settings are required for complimentary access. Real subscriptions continue through the existing billing paths.

## Verify each serving revision

- Sign in with the verified owner account. Open Pricing and confirm ContentPaysBundle access. In ProductWorks, confirm the Bundle tier, unlimited membership allowance, and a separate remaining operational limit. Open a previously saved product and confirm it loads as the same account. Test an additional generation within the daily and hourly safety limits when you intend to generate content.
- With the owner signed in, the authenticated `/api/billing/entitlements` should report `isBundleSubscriber: true` and include all registered premium apps. `/api/productworks/status` should report `tier: "bundle"`, `canGenerate: true`, and `remainingFreeGenerations: null`. The independent ProductWorks generation rate and concurrency limits still apply.
- Sign out, then sign in with a separate free account. Confirm its original plan and ProductWorks allowance. The membership endpoints require a valid session and reject cross-account access. The server checks the configured UID before evaluating the owner email.
- If the owner still shows Free, confirm the browser is connected to the intended serving revision, both variables exist there, and Firebase Authentication contains the matching enabled and verified record. Check Cloud Run logs for `[OWNER_ENTITLEMENT] Firebase account lookup failed` and verify the service account's permission. Never paste ID tokens or service account keys into a chat or deployment note.
