# Direct Cloud Run releases

GitHub main is the intended release source after branch reconciliation. The manual Cloud Run release candidate workflow validates an exact reviewed main commit without deploying it. Run it only from the reviewed workflow on main.

Before enabling deployment, inspect the existing Cloud Run service threadsworks in project studio-6594275665-9cb0f, region us-west1. Verify domain mapping, build method, runtime identity, port, environment variable names, secret references, database configuration, traffic and rollback revision. Never copy secret values into GitHub or logs.

Configure GitHub OIDC Workload Identity Federation with a repository and main-ref restricted identity, a least-privilege deployment service account, and a protected production environment. Verify required Artifact Registry and build permissions. Do not create long-lived service account keys.

The deployment stage is deliberately not enabled yet. First validate the actual build configuration and environment preservation. Build an immutable image from the reviewed commit, deploy a no-traffic revision preserving existing service configuration, smoke-test the revision, then explicitly approve traffic promotion. Roll back to the previous verified revision on failure. Do not deploy the divergent development branch directly.

GitHub Actions and Google Cloud usage remain subject to their own quotas and billing. No AI Studio generation is required for this intended pipeline.
