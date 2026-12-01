import test from 'node:test'
import assert from 'node:assert/strict'
import { forgetMagpieAccount } from '../lib/remove-account.js'
import { apply } from '../lib/index.js'

const account = { type: 'workbuddy', region: 'global', accountName: 'same@example.com' }
const listing = (users) => ({ providers: [{ id: 'workbuddy-ai', account: { agent: 'workbuddy-ai', logins: users.map(user => ({ user })) } }, { id: 'workbuddy', account: { agent: 'workbuddy', logins: [{ user: account.accountName }] } }] })
const web = { base: 'http://127.0.0.1:1234', cookie: 'local-session=private' }

test('removes only the selected international account and verifies it is gone', async () => {
  const calls = []
  await forgetMagpieAccount(web, account, async (url, init) => {
    calls.push({ url, init })
    return Response.json(calls.length === 1 ? listing([account.accountName, 'other']) : listing(['other']))
  })
  assert.deepEqual(calls.map(c => new URL(c.url).pathname), ['/api/providers', '/api/login/forget', '/api/providers'])
  assert.deepEqual(JSON.parse(calls[1].init.body), { agent: 'workbuddy-ai', user: account.accountName })
  assert.equal(calls[1].init.headers.cookie, web.cookie)
})

test('rejects missing and ambiguous accounts before sending a mutation', async () => {
  for (const users of [[], [account.accountName, account.accountName]]) {
    let calls = 0
    await assert.rejects(forgetMagpieAccount(web, account, async () => { calls++; return Response.json(listing(users)) }), /唯一匹配/)
    assert.equal(calls, 1)
  }
})

test('does not report success when Magpie refuses or still lists the account', async () => {
  for (const status of [200, 500]) {
    let calls = 0
    await assert.rejects(forgetMagpieAccount(web, account, async () => {
      calls++
      return Response.json(listing([account.accountName]), { status: calls === 2 ? status : 200 })
    }), status === 500 ? /HTTP 500/ : /仍保留/)
  }
})

test('remove route rejects unconfirmed, cross-site and stale selections', async () => {
  const routes = new Map()
  apply({ effect: fn => fn(), connection: { fetch: { register: route => { routes.set(route.path, route); return () => {} } } } })
  const route = routes.get('/api/quota-dashboard/accounts/remove')
  const post = (body, origin = 'http://localhost') => route.fetch(new Request('http://localhost/api/quota-dashboard/accounts/remove', { method: 'POST', headers: { 'content-type': 'application/json', origin }, body: JSON.stringify(body) }))
  assert.equal((await post({ id: 'anything' })).status, 400)
  assert.equal((await post({ id: 'anything', confirmed: true }, 'https://elsewhere.example')).status, 403)
  assert.equal((await post({ id: 'nonexistent:test:id', confirmed: true })).status, 409)
})
