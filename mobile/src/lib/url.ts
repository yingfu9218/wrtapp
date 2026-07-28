export function normalizeRouterUrl(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throw new Error('请输入路由器地址');
  }

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  const withoutProtocolPrefix = trimmed.startsWith('//')
    ? trimmed.slice(2)
    : trimmed;
  const inferredScheme = /:443(?:\/|$)/.test(withoutProtocolPrefix)
    ? 'https:'
    : 'http:';
  const withScheme = hasScheme
    ? trimmed
    : trimmed.startsWith('//')
      ? `${inferredScheme}${trimmed}`
      : `${inferredScheme}//${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new Error(
      '路由器地址格式不正确，请填写 IP、域名或完整的 HTTP(S) 地址',
    );
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new Error('仅支持 HTTP 或 HTTPS 地址');
  }
  if (!url.hostname) {
    throw new Error('路由器地址中缺少 IP 或域名');
  }
  if (url.username || url.password) {
    throw new Error('路由器地址中不能包含用户名或密码');
  }

  // RouterRepository 的 LuCI、ubus 和控制器路径都以路由器根地址为基准。
  // 用户粘贴 LuCI 登录页或 /ubus 地址时也统一保存为 origin。
  url.pathname = '/';
  url.search = '';
  url.hash = '';
  return url.toString().replace(/\/$/, '');
}
