export type VerifiedSession = Readonly<{
  accountId: string;
  generation: bigint;
  deviceId: string;
}>;

export interface ManagedAccessStore {
  // Implement with managed.can_access on the operation's transaction.
  canAccess(session: VerifiedSession, conversationId: string, attachmentId?: string): Promise<boolean>;
}

export type ProtectedResource =
  | { kind: 'history' | 'subscribe' | 'delivery' | 'send'; conversationId: string }
  | { kind: 'attachment'; conversationId: string; attachmentId: string };

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

export async function requireAccess(
  store: ManagedAccessStore, session: VerifiedSession | null, resource: ProtectedResource,
) {
  if (!session) throw new Error('AUTH_REQUIRED');
  const file = resource.kind === 'attachment' ? resource.attachmentId : undefined;
  if (!uuid.test(resource.conversationId) ||
      (resource.kind === 'attachment' && (!file || !uuid.test(file))) ||
      !await store.canAccess(session, resource.conversationId, file)) {
    throw new Error('NOT_FOUND');
  }
}
