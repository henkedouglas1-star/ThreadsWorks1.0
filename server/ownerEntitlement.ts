import { getAuth } from "firebase-admin/auth";

/** The caller UID comes from verified authentication or a stored, server-owned job. */
export async function hasOwnerEntitlement(
  userId: string,
  env: NodeJS.ProcessEnv = process.env
): Promise<boolean> {
  const ownerUid = env.CONTENTPAYS_FOUNDER_UID?.trim();
  const ownerEmail = env.CONTENTPAYS_FOUNDER_EMAIL?.trim().toLowerCase();
  if (!ownerEmail || !ownerUid || userId !== ownerUid) return false;

  try {
    const account = await getAuth().getUser(userId);
    return account.uid === ownerUid &&
      !account.disabled &&
      account.emailVerified === true &&
      account.email?.trim().toLowerCase() === ownerEmail;
  } catch (error) {
    console.warn("[OWNER_ENTITLEMENT] Firebase account lookup failed", {
      code: (error as { code?: string })?.code || "unknown"
    });
    return false;
  }
}
