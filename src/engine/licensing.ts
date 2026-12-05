export function assertLicense(runtime: { environmentType: string; license?: { active?: boolean } }): void {
  if (runtime.license?.active === true) return;
  if (['DEVELOPMENT', 'STAGING'].includes(runtime.environmentType) && runtime.license?.active !== false) return;
  throw new Error('An active Acction Marketplace license or trial is required. Ask your Jira site admin to manage the subscription.');
}
