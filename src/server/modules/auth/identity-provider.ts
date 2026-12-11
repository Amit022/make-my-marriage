/**
 * Provider-neutral identity boundary for a future OIDC authorization-code flow.
 * Implement this adapter only after an identity provider is selected.
 */
export interface VerifiedIdentity {
  provider: string;
  subject: string;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
}

export interface IdentityProvider {
  createAuthorizationUrl(input: {
    state: string;
    nonce: string;
    redirectUri: string;
  }): Promise<string>;

  exchangeAuthorizationCode(input: {
    code: string;
    state: string;
    nonce: string;
    redirectUri: string;
  }): Promise<VerifiedIdentity>;
}
