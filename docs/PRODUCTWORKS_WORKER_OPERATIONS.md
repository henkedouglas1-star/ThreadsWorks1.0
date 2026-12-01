# ProductWorks worker on Cloud Run

The release workflow builds and publishes an image. It does not configure or deploy the Cloud Run service, Cloud Tasks queue, or Scheduler job. Verify the active revision and traffic split before attributing a production retry failure to a code version. The service inspected by CI is `threadsworks` in `studio-6594275665-9cb0f`, region `us-west1`.

## Revision settings

| Name | Expected value |
| --- | --- |
| `PRODUCTWORKS_TASKS_PROJECT` | Google Cloud project ID that owns the queue. |
| `PRODUCTWORKS_TASKS_REGION` | Queue location, as returned by Cloud Tasks. |
| `PRODUCTWORKS_TASKS_QUEUE` | Queue ID only, without the resource path. |
| `PRODUCTWORKS_WORKER_BASE_URL` | HTTPS Cloud Run service origin from `status.url`, without a route, query, or credentials. |
| `PRODUCTWORKS_WORKER_OIDC_AUDIENCE` | A single audience for Cloud Tasks, normally the exact Cloud Run service URL without a trailing slash. Use the same value for Scheduler. |
| `PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL` | Exact Google service-account email used to sign Tasks and Scheduler ID tokens. `AUTHORIZED_SERVICE_ACCOUNT_EMAIL` is a legacy fallback. |
| `PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH` | `true`. Keep `PRODUCTWORKS_ALLOW_INLINE_FALLBACK` unset on production. |
| `GEMINI_API_KEY` | Existing Secret Manager binding. ProductWorks uses it for AI generation. |
| `PRODUCTWORKS_MODEL` | Optional model override. Falls back to `GEMINI_MODEL` and then the code default. |
| `THREADSWORKS_DISABLE_BACKGROUND_WORKERS` | Leave unset in production. `1` disables in-process sweeps for release smoke tests. |
| `PRODUCTWORKS_WORKER_SECRET` | Optional Secret Manager binding for existing authenticated callers using `x-worker-secret` or bearer authentication. `CRON_SECRET_KEY` is the fallback. Tasks and Scheduler should use OIDC. |

Keep the current membership and billing settings. Worker delivery uses Google Application Default Credentials from the Cloud Run **runtime** service account. It has no dependency on Stripe credentials or on the GitHub deployer identity.

## Provision or verify delivery

1. Enable the Cloud Tasks and Cloud Scheduler APIs in the relevant project. Verify that the queue exists and is running in its configured location. Use a bounded retry policy with exponential backoff. For example, run `gcloud tasks queues update "$queue_id" --project="$queue_project" --location="$queue_region" --max-attempts=12 --min-backoff=10s --max-backoff=300s --max-doublings=5`. Review existing queue consumers before changing its policy.
2. Grant the Cloud Run runtime account `cloudtasks.tasks.create` and `cloudtasks.tasks.get` on the queue. The second permission confirms that a duplicate task name still has a live task. A least-privilege custom role can include both permissions. Grant the runtime account `iam.serviceAccounts.actAs` on the OIDC account. Verify the Cloud Tasks and Scheduler service agents retain their service-agent roles for token minting. The Scheduler job creator also needs `iam.serviceAccounts.actAs` on the OIDC account. For an IAM-protected Cloud Run target, the OIDC account needs `roles/run.invoker` on that service. The app additionally verifies the signed Google ID token, verified email, and audience.
3. Publish the reviewed build and deploy the resulting image digest with the normal release process. Preserve the existing runtime account, secrets, and unrelated env variables. Add the worker settings with `--update-env-vars` to preserve existing variables. Set the Cloud Run request timeout to at least 1800 seconds to match the task deadline. Inspect and smoke-test the candidate revision before shifting production traffic.
4. Cloud Tasks POSTs to `/api/productworks/worker/run/:jobId` with a generated OIDC bearer token and a JSON delivery generation. Use an independent Cloud Scheduler HTTP job for recovery when enqueueing fails, Cloud Run scales to zero, or a task exhausts redelivery. Point it at `POST /api/productworks/worker/sweep` with the same account and audience. Sweep one job per request to bound execution time. Create the job if missing or use `update http` for an existing job with the equivalent flags.

```bash
gcloud scheduler jobs create http "$sweep_job" \
  --project="$service_project" --location="$scheduler_region" \
  --schedule='* * * * *' --time-zone=Etc/UTC \
  --uri="$worker_origin/api/productworks/worker/sweep" --http-method=POST \
  --oidc-service-account-email="$worker_identity" \
  --oidc-token-audience="$worker_audience" \
  --headers='Content-Type=application/json' --message-body='{"maxJobs":1}' \
  --attempt-deadline=1800s
```

5. Verify the Cloud Run runtime account has Firestore read/write access (typically `roles/datastore.user`) to the named database `ai-studio-threadsworks-b76f7533-a28e-409a-9ce3-3b12bcbfbf3d`. Ensure the existing `productworks_jobs` COLLECTION indexes are deployed and ready for `status ASC, leaseExpiresAt ASC` (recovery), `ownerId ASC, idempotencyKey ASC` (creation lookup), and `ownerId ASC, productId ASC` (saved-product fallback). The declarations are in `firestore.indexes.json`. Deploy reviewed indexes via `firebase deploy --only firestore:indexes --project studio-6594275665-9cb0f` if missing.

For a reviewed candidate deployment, supply the current image digest and verified queue and identity values. This example keeps the existing service settings and gives the new revision a tag for validation before moving traffic.

```bash
gcloud run deploy threadsworks --project=studio-6594275665-9cb0f \
  --region=us-west1 --image="$reviewed_image_digest" --timeout=1800s \
  --no-traffic --tag=productworks-candidate \
  --update-env-vars="PRODUCTWORKS_TASKS_PROJECT=$queue_project,PRODUCTWORKS_TASKS_REGION=$queue_region,PRODUCTWORKS_TASKS_QUEUE=$queue_id,PRODUCTWORKS_WORKER_BASE_URL=$worker_origin,PRODUCTWORKS_WORKER_OIDC_AUDIENCE=$worker_audience,PRODUCTWORKS_WORKER_SERVICE_ACCOUNT_EMAIL=$worker_identity,PRODUCTWORKS_REQUIRE_DURABLE_DISPATCH=true"
```

A candidate's normal task URL still follows the configured worker origin and its traffic routing. Validate real enqueue, invocation, and recovery on a staging service and queue, or validate the live retry after the reviewed traffic shift. A tagged candidate health check alone does not exercise task delivery to that revision.

## Diagnose and verify a retry

- Check Cloud Run logs for JSON event `productworks_dispatch_failed` by job ID. It records the attempt, HTTP status, missing setting names, and base URL validity. A missing variable, queue not found, invalid request, or IAM failure requires configuration repair. Timeout and upstream 5xx responses warrant checking queue delivery and the independent sweep.
- Check worker responses and logs. A 401 means app worker authentication failed. A 503 with `already_leased` keeps the Cloud Tasks delivery eligible for later retry. A 200 with `superseded_delivery` or a terminal status acknowledges an obsolete or finished delivery. For Scheduler, verify a successful request and a subsequent Firestore checkpoint. A logged sweep error can indicate a missing index or runtime permissions.
- In My Products, retry the existing unfinished product. Record its product ID, job ID, already-completed section IDs and contents, and account usage before the retry. Confirm progress resumes from those sections and finishes on the same product and job. Reconnect or repeat the retry during execution and verify a single active lease. Verify the final usage delta is at most one for an uncharged job and zero for an already charged job. The finished product should open for review.
