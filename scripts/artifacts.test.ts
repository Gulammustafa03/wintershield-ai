import { describe, expect, it } from 'vitest'
import { unzipSync } from 'fflate'
import { archive, stackSettings } from './artifacts.ts'

const values = {
  WebOrigin: 'https://main.example.test',
  ApiUrl: 'https://abcdefghij.execute-api.ap-south-1.amazonaws.com',
  CognitoIssuer: 'https://cognito-idp.ap-south-1.amazonaws.com/ap-south-1_example',
  CognitoDomain: 'https://wintershield-example.auth.ap-south-1.amazoncognito.com',
  PoolId: 'ap-south-1_example',
  CognitoClientId: 'testclient',
  RedirectUri: 'https://main.example.test/',
  LogoutUri: 'https://main.example.test/',
  Other: 'never-copy',
}
function outputs(patch: Record<string, string> = {}) {
  return Object.entries({ ...values, ...patch }).map(([OutputKey, OutputValue]) => ({
    OutputKey,
    OutputValue,
  }))
}
describe('public release configuration', () => {
  it('reads exactly the six public settings from explicit stack outputs', () => {
    expect(stackSettings(outputs())).toEqual({
      api: values.ApiUrl,
      issuer: values.CognitoIssuer,
      domain: values.CognitoDomain,
      client: values.CognitoClientId,
      redirect: values.RedirectUri,
      logout: values.LogoutUri,
    })
  })
  it.each([
    { WebOrigin: 'http://localhost:5173' },
    { WebOrigin: 'https://main.example.test/' },
    { RedirectUri: 'https://different.example.test/' },
    { LogoutUri: '' },
    { CognitoClientId: '' },
    { ApiUrl: 'https://other.example.test' },
    { PoolId: 'ap-south-1_wrong' },
    { CognitoDomain: 'https://example.auth.us-east-1.amazoncognito.com' },
    { ApiUrl: values.ApiUrl + '?token=no' },
  ])('rejects inconsistent outputs %j', (patch) => {
    expect(() => stackSettings(outputs(patch))).toThrow()
  })
  it('refuses missing or duplicate output sets', () => {
    expect(() => stackSettings({})).toThrow()
    expect(() => stackSettings([...outputs(), ...outputs()])).toThrow()
  })
})
describe('release isolation', () => {
  it('writes root-level files with repeatable hashes regardless of input order', () => {
    const index = Buffer.from('index'),
      js = Buffer.from('application')
    const zip = archive({ 'index.html': index, 'assets/app.js': js })
    expect(archive({ 'assets/app.js': js, 'index.html': index })).toEqual(zip)
    expect(Object.keys(unzipSync(zip))).toEqual(['assets/app.js', 'index.html'])
  })
  it.each([
    '../index.html',
    'assets/../index.html',
    'dist/index.html',
    '.env.local',
    'assets/app.js.map',
    '\\index.html',
    'secrets.pem',
  ])('rejects disallowed archive path %s', (name) => {
    expect(() => archive({ [name]: Buffer.from('x') })).toThrow()
  })
  it('refuses test identity markers and private material', () => {
    for (const content of [
      'local-test-coordinator',
      ['-----BEGIN', 'PRIVATE KEY-----'].join(' '),
      '',
    ]) {
      expect(() => archive({ 'assets/app.js': Buffer.from(content) })).toThrow()
    }
  })
})
