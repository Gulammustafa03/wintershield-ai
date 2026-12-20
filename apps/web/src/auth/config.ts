export type Settings = {
  api: string
  issuer: string
  client: string
  domain: string
  redirect: string
  logout: string
}

export function validateSettings(
  env: Record<string, string | undefined>,
  origin: string,
): Settings | null {
  const api = env.VITE_API_URL?.replace(/\/$/, '')
  const issuer = env.VITE_COGNITO_ISSUER
  const client = env.VITE_COGNITO_CLIENT_ID
  const domain = env.VITE_COGNITO_DOMAIN?.replace(/\/$/, '')
  const redirect = env.VITE_REDIRECT_URI
  const logout = env.VITE_LOGOUT_URI || redirect
  if (!api || !issuer || !client || !domain || !redirect || !logout) return null
  if (
    !/^https:\/\/[a-z0-9.-]+(:\d{1,5})?$/.test(api) ||
    !/^https:\/\/cognito-idp\.[a-z0-9-]+\.amazonaws\.com\/[\w-]+$/.test(issuer) ||
    !/^https:\/\/[a-z0-9-]+\.auth\.[a-z0-9-]+\.amazoncognito\.com$/.test(domain) ||
    !/^[a-zA-Z0-9]{1,128}$/.test(client) ||
    !/^(https:\/\/[a-z0-9.-]+|http:\/\/(127\.0\.0\.1|localhost))(:\d{1,5})?$/.test(origin) ||
    redirect !== origin + '/' ||
    logout !== origin + '/'
  )
    return null
  return { api, issuer, client, domain, redirect, logout }
}

const config = {
  VITE_API_URL: import.meta.env.VITE_API_URL,
  VITE_COGNITO_ISSUER: import.meta.env.VITE_COGNITO_ISSUER,
  VITE_COGNITO_CLIENT_ID: import.meta.env.VITE_COGNITO_CLIENT_ID,
  VITE_COGNITO_DOMAIN: import.meta.env.VITE_COGNITO_DOMAIN,
  VITE_REDIRECT_URI: import.meta.env.VITE_REDIRECT_URI,
  VITE_LOGOUT_URI: import.meta.env.VITE_LOGOUT_URI,
}
export const hasAuthConfig = !!(
  config.VITE_COGNITO_ISSUER ||
  config.VITE_COGNITO_CLIENT_ID ||
  config.VITE_COGNITO_DOMAIN ||
  config.VITE_REDIRECT_URI ||
  config.VITE_LOGOUT_URI
)
export const settings =
  typeof window === 'undefined' || import.meta.env.MODE === 'demo'
    ? null
    : validateSettings(config, window.location.origin)
