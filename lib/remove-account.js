// Use Magpie's own web account contract; never edit its sign-in files.
export async function forgetMagpieAccount(web, account, fetchImpl = fetch) {
  const provider = account.type === 'workbuddy'
    ? account.region === 'global' ? 'workbuddy-ai' : 'workbuddy'
    : account.type
  const list = async () => {
    const response = await fetchImpl(`${web.base}/api/providers`, {
      headers: { cookie: web.cookie }, signal: AbortSignal.timeout(20000)
    })
    if (!response.ok) throw new Error(`Magpie 账号列表读取失败（HTTP ${response.status}）`)
    return response.json()
  }
  const find = (payload) => (payload.providers || []).find((p) => p.id === provider)?.account
  const current = find(await list())
  const matches = current?.logins?.filter((login) => login.user === account.accountName) || []
  if (!current?.agent || matches.length !== 1) throw new Error('Magpie 中未找到唯一匹配的账号，请刷新额度后重试')
  const response = await fetchImpl(`${web.base}/api/login/forget`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: web.cookie },
    body: JSON.stringify({ agent: current.agent, user: matches[0].user }),
    signal: AbortSignal.timeout(20000)
  })
  if (!response.ok) throw new Error(`Magpie 移除账号失败（HTTP ${response.status}）`)
  // Do not report success until Magpie's current listing confirms the removal.
  if (find(await list())?.logins?.some((login) => login.user === account.accountName)) {
    throw new Error('Magpie 仍保留该账号，请稍后刷新确认，不要重复点击移除')
  }
}
