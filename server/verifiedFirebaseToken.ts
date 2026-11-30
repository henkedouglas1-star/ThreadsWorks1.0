/** Verify a Firebase bearer token without trusting any client-decoded JWT claims. */
export async function verifyFirebaseBearerToken<T>(
  authorizationHeader: unknown,
  verifyIdToken: (idToken: string) => Promise<T>
): Promise<T | null> {
  if (typeof authorizationHeader !== "string") return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  try {
    return await verifyIdToken(match[1]);
  } catch {
    return null;
  }
}
