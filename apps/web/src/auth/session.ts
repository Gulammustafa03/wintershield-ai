import { InMemoryWebStorage, UserManager, WebStorageStateStore } from 'oidc-client-ts'
import { actorSchema } from '@wintershield/contracts'
import { coordinatorScope } from '@wintershield/contracts/routes'
import type { Settings } from './config'

export type Session = { access: string; subject: string; expires: number }

export function createLogin(config: Settings) {
  const manager = new UserManager({
    authority: config.issuer,
    client_id: config.client,
    redirect_uri: config.redirect,
    response_type: 'code',
    response_mode: 'query',
    scope: 'openid ' + coordinatorScope,
    disablePKCE: false,
    automaticSilentRenew: false,
    loadUserInfo: false,
    monitorSession: false,
    requestTimeoutInSeconds: 10,
    staleStateAgeInSeconds: 600,
    metadata: {
      issuer: config.issuer,
      authorization_endpoint: config.domain + '/oauth2/authorize',
      token_endpoint: config.domain + '/oauth2/token',
      revocation_endpoint: config.domain + '/oauth2/revoke',
    },
    // Only the one-time redirect transaction needs to survive a page change.
    stateStore: new WebStorageStateStore({
      store: window.sessionStorage,
      prefix: 'wintershield.oidc.',
    }),
    userStore: new WebStorageStateStore({ store: new InMemoryWebStorage() }),
  })
  return {
    async signIn() {
      await manager.clearStaleState()
      await manager.signinRedirect({ nonce: crypto.randomUUID(), prompt: 'login' })
    },
    async callback(url: string): Promise<Session> {
      const user = await manager.signinRedirectCallback(url)
      if (
        !user.access_token ||
        !user.expires_at ||
        user.expired ||
        !user.scopes.includes(coordinatorScope)
      )
        throw new Error('Invalid access response')
      return {
        access: user.access_token,
        subject: actorSchema.parse(user.profile.sub),
        expires: user.expires_at * 1000,
      }
    },
    async clear() {
      await manager.removeUser()
    },
    async signOut() {
      const url = new URL('/logout', config.domain)
      url.searchParams.set('client_id', config.client)
      url.searchParams.set('logout_uri', config.logout)
      try {
        await manager.revokeTokens(['refresh_token'])
      } catch {
        // A failed revocation must not trap the coordinator on this device.
      } finally {
        await manager.removeUser()
        window.location.replace(url.href)
      }
    },
  }
}
