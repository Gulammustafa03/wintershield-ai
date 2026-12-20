import { validateSettings } from './settings'
export { validateSettings, type Settings } from './settings'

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
