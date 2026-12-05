export interface UserContext {
  accountId?: string;
  principal?: { accountId?: string };
  actorAccountId?: string;
  moduleKey?: string;
  extension?: { issue?: { key?: string } };
}

// Resolver context and raw function context have different trusted user shapes.
// Never resolve workspace ownership from tool inputs, payload.context, or an impersonating admin.
export function accountIdFromContext(context: UserContext): string {
  const accountId = context.principal?.accountId ?? context.accountId;
  if (typeof accountId !== 'string' || !accountId.trim()) throw new Error('Authenticated account context is required');
  return accountId;
}
