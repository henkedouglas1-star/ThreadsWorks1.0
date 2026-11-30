type StripeCustomerRecord = {
  id: string;
  deleted?: boolean;
  livemode?: boolean;
  metadata?: Record<string, string | undefined>;
};

/** Resolve a Stripe customer only from a server-owned user mapping or UID-verified metadata. */
export async function resolveOwnedStripeCustomer(
  db: any,
  stripe: any,
  userId: string,
  email?: string
): Promise<StripeCustomerRecord | null> {
  if (!userId || userId.includes("/")) return null;
  const mappedIds = new Set<string>();
  const candidates = new Set<string>();

  try {
    const userMapping = await db.collection("stripe_customers_by_user").doc(userId).get();
    const data = userMapping.exists ? userMapping.data() : undefined;
    const mappedId = data?.customerId;
    if (typeof mappedId === "string" && /^cus_[A-Za-z0-9]+$/.test(mappedId) && (!data?.userId || data.userId === userId)) {
      mappedIds.add(mappedId);
      candidates.add(mappedId);
    }
  } catch {
    // Continue with the other server-owned mapping and metadata paths.
  }

  try {
    const mappedCustomers = await db.collection("stripe_customers").where("userId", "==", userId).limit(10).get();
    for (const doc of mappedCustomers.docs || []) {
      if (/^cus_[A-Za-z0-9]+$/.test(doc.id) && doc.data()?.userId === userId) {
        mappedIds.add(doc.id);
        candidates.add(doc.id);
      }
    }
  } catch {
    // Continue only with candidates that can independently prove the UID in Stripe metadata.
  }

  if (email) {
    try {
      const stripeCustomers = await stripe.customers.list({ email, limit: 10 });
      for (const customer of stripeCustomers.data || []) {
        const metadataUserId = customer.metadata?.firebaseUid || customer.metadata?.userId;
        if (metadataUserId === userId && /^cus_[A-Za-z0-9]+$/.test(customer.id)) candidates.add(customer.id);
      }
    } catch {
      // A customer search failure must not fall back to email-only ownership.
    }
  }

  for (const customerId of candidates) {
    try {
      const customer = await stripe.customers.retrieve(customerId);
      if (customer.deleted === true || customer.id !== customerId) continue;
      const metadataUserId = customer.metadata?.firebaseUid || customer.metadata?.userId;
      if (metadataUserId && metadataUserId !== userId) continue;
      if (metadataUserId === userId || mappedIds.has(customerId)) return customer;
    } catch {
      // A stale or inaccessible Stripe customer mapping is ignored.
    }
  }
  return null;
}
