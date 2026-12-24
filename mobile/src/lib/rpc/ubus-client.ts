import { normalizeRouterUrl } from '@/lib/url';

type JsonRecord = Record<string, unknown>;
type UbusResult<T> = [number, T?];

interface UbusEnvelope<T> {
  jsonrpc: '2.0';
  id: number;
  result?: UbusResult<T>;
  error?: { code: number; message: string };
}

export interface LoginResult {
  ubus_rpc_session: string;
  timeout: number;
  expires: number;
  acls?: JsonRecord;
  data?: JsonRecord;
}

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

let rpcId = 1;
const anonymousSession = '00000000000000000000000000000000';
const requestedSessionTimeoutSeconds = 3600;
const sessionRenewalLeewayMs = 30_000;

export class RouterRpcError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
    public readonly ubusCode?: number,
  ) {
    super(message);
  }
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = 9000,
): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new RouterRpcError('连接路由器超时，请确认手机与路由器在同一局域网');
    }
    throw new RouterRpcError(
      error instanceof Error ? error.message : '无法连接路由器',
    );
  } finally {
    clearTimeout(timeout);
  }
}

export class UbusClient {
  baseUrl: string;
  private rpcUrl: string;
  private credentials?: {
    username: string;
    password: string;
    timeout: number;
  };
  private sessionTimeoutMs = 0;
  private sessionExpiresAt = 0;
  private refreshPromise?: Promise<void>;
  /** 重新登录后仍被 rpcd 拒绝的调用；记住它们，避免轮询时反复登录。 */
  private deniedCalls = new Set<string>();
  private luciLoginPromise?: Promise<void>;
  private luciLoginAt = 0;

  constructor(
    baseUrl: string,
    private session = anonymousSession,
    rpcUrl?: string,
  ) {
    this.baseUrl = normalizeRouterUrl(baseUrl);
    this.rpcUrl = rpcUrl ?? `${this.baseUrl}/ubus`;
  }

  static async login(
    baseUrl: string,
    username: string,
    password: string,
  ): Promise<{ client: UbusClient; login: LoginResult }> {
    const anonymous = new UbusClient(baseUrl);
    const login = await anonymous.requestCall<LoginResult>(
      'session',
      'login',
      {
        username,
        password,
        timeout: requestedSessionTimeoutSeconds,
      },
    );
    if (!login.ubus_rpc_session) {
      throw new RouterRpcError('登录响应中没有会话令牌');
    }
    const client = new UbusClient(
      anonymous.baseUrl,
      login.ubus_rpc_session,
      anonymous.rpcUrl,
    );
    client.credentials = {
      username,
      password,
      timeout: requestedSessionTimeoutSeconds,
    };
    client.applyLogin(login);
    return { client, login };
  }

  async probeReachable(timeoutMs = 3500): Promise<boolean> {
    try {
      await fetchWithTimeout(
        this.baseUrl,
        { method: 'GET', headers: { Accept: 'text/html,*/*' } },
        timeoutMs,
      );
      return true;
    } catch {
      return false;
    }
  }

  async call<T = JsonRecord>(
    object: string,
    method: string,
    params: JsonRecord = {},
    timeoutMs = 9000,
  ): Promise<T> {
    const isLogin = object === 'session' && method === 'login';
    if (!isLogin) await this.ensureSession();
    const sessionAtRequest = this.session;

    try {
      return await this.requestCall<T>(object, method, params, timeoutMs);
    } catch (reason) {
      if (
        !isLogin &&
        reason instanceof RouterRpcError &&
        reason.ubusCode === 6 &&
        this.credentials
      ) {
        const target = [
          `${object}.${method}`,
          params.command ?? params.path ?? params.config,
        ]
          .filter(Boolean)
          .join(' ');
        const denied = () =>
          new RouterRpcError(
            `路由器未授权当前账号执行此操作（${target}）`,
            reason.status,
            6,
          );
        if (this.deniedCalls.has(target)) throw denied();
        if (this.session === sessionAtRequest) {
          await this.refreshSession(true);
        }
        try {
          return await this.requestCall<T>(object, method, params, timeoutMs);
        } catch (retryReason) {
          if (
            retryReason instanceof RouterRpcError &&
            retryReason.ubusCode === 6
          ) {
            this.deniedCalls.add(target);
            throw denied();
          }
          throw retryReason;
        }
      }
      throw reason;
    }
  }

  private async requestCall<T = JsonRecord>(
    object: string,
    method: string,
    params: JsonRecord = {},
    timeoutMs = 9000,
  ): Promise<T> {
    const payload = {
      jsonrpc: '2.0',
      id: rpcId++,
      method: 'call',
      params: [this.session, object, method, params],
    };

    const requestInit: RequestInit = {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    };
    const endpoints = [
      this.rpcUrl,
      new URL('/ubus', `${this.baseUrl}/`).toString(),
      new URL('/cgi-bin/luci/admin/ubus', `${this.baseUrl}/`).toString(),
    ];
    const tried = new Set<string>();
    let lastError: RouterRpcError | null = null;

    while (endpoints.length) {
      const endpoint = endpoints.shift()!;
      if (tried.has(endpoint)) continue;
      tried.add(endpoint);

      let response: Response;
      try {
        response = await fetchWithTimeout(endpoint, requestInit, timeoutMs);
      } catch (reason) {
        lastError =
          reason instanceof RouterRpcError
            ? reason
            : new RouterRpcError('无法连接路由器');
        const secureEndpoint = new URL(endpoint);
        if (secureEndpoint.protocol === 'http:') {
          secureEndpoint.protocol = 'https:';
          if (secureEndpoint.port === '80') secureEndpoint.port = '';
          const secureUrl = secureEndpoint.toString();
          if (!tried.has(secureUrl)) endpoints.unshift(secureUrl);
        }
        continue;
      }
      const responseUrl = response.url || endpoint;
      const text = await response.text();
      if (responseUrl !== endpoint && !tried.has(responseUrl)) {
        endpoints.unshift(responseUrl);
      }

      if (!response.ok) {
        const rfc1918Rejected =
          response.status === 403 &&
          /RFC1918|public server address|DNS rebind/i.test(text);
        lastError = new RouterRpcError(
          rfc1918Rejected
            ? '路由器拒绝了域名 Host 请求，请在 uHTTPd 中允许该内网域名'
            : `路由器 RPC 接口返回 HTTP ${response.status}`,
          response.status,
        );
        continue;
      }

      let body: UbusEnvelope<T>;
      try {
        body = JSON.parse(text) as UbusEnvelope<T>;
      } catch {
        /*
         * fetch 会自动跟随重定向。部分服务器用 301/302 将域名从 HTTP
         * 跳到 HTTPS，此时 POST 可能被改成 GET，最终返回 LuCI HTML。
         * 将最终 URL 加入队首并用原始 JSON-RPC POST 重新请求。
         */
        lastError = new RouterRpcError(
          /<html|<!doctype/i.test(text)
            ? '路由器地址可以访问，但 RPC 请求被重定向到了网页'
            : '路由器 RPC 接口返回了无法识别的数据',
          response.status,
        );
        continue;
      }

      if (body.error) {
        const isParseError =
          body.error.code === -32700 ||
          /parse error/i.test(body.error.message ?? '');
        if (isParseError) {
          lastError = new RouterRpcError(
            '路由器 RPC 接口无法解析请求，已尝试域名重定向和 LuCI 兼容入口',
            response.status,
            body.error.code,
          );
          continue;
        }
        throw new RouterRpcError(
          body.error.message,
          response.status,
          body.error.code,
        );
      }

      if (body.jsonrpc !== '2.0' || !Array.isArray(body.result)) {
        lastError = new RouterRpcError(
          '路由器 RPC 接口返回了无效的 JSON-RPC 响应',
          response.status,
        );
        continue;
      }

      this.adoptRpcEndpoint(responseUrl);
      const [code, result] = body.result;
      if (code !== 0) {
        const isLogin = object === 'session' && method === 'login';
        const message =
          code === 6
            ? isLogin
              ? '路由器用户名或密码错误'
              : '当前会话没有执行此操作的权限，或登录会话已过期'
            : `OpenWrt ubus 调用失败（错误码 ${code}）`;
        throw new RouterRpcError(message, response.status, code);
      }
      if (this.credentials && this.session !== anonymousSession) {
        this.sessionExpiresAt = Date.now() + this.sessionTimeoutMs;
      }
      return (result ?? {}) as T;
    }

    throw (
      lastError ??
      new RouterRpcError('找不到可用的 OpenWrt ubus 或 LuCI RPC 接口')
    );
  }

  private applyLogin(login: LoginResult) {
    this.session = login.ubus_rpc_session;
    const expiresSeconds = Number(login.expires);
    const timeoutSeconds = Number(login.timeout);
    const requestedSeconds = this.credentials?.timeout ?? 0;
    const lifetimeSeconds =
      [expiresSeconds, timeoutSeconds, requestedSeconds].find(
        (value) => Number.isFinite(value) && value > 0,
      ) ?? requestedSessionTimeoutSeconds;
    this.sessionTimeoutMs = lifetimeSeconds * 1000;
    this.sessionExpiresAt = Date.now() + this.sessionTimeoutMs;
  }

  private async ensureSession() {
    if (
      !this.credentials ||
      this.session === anonymousSession ||
      Date.now() < this.sessionExpiresAt - sessionRenewalLeewayMs
    ) {
      return;
    }
    await this.refreshSession();
  }

  private async refreshSession(force = false) {
    if (!this.credentials) {
      throw new RouterRpcError('当前连接没有可用于自动续登的凭据');
    }
    if (
      !force &&
      this.session !== anonymousSession &&
      Date.now() < this.sessionExpiresAt - sessionRenewalLeewayMs
    ) {
      return;
    }
    if (!this.refreshPromise) {
      this.refreshPromise = (async () => {
        const anonymous = new UbusClient(
          this.baseUrl,
          anonymousSession,
          this.rpcUrl,
        );
        const login = await anonymous.requestCall<LoginResult>(
          'session',
          'login',
          {
            username: this.credentials!.username,
            password: this.credentials!.password,
            timeout: this.credentials!.timeout,
          },
        );
        if (!login.ubus_rpc_session) {
          throw new RouterRpcError('自动续登响应中没有会话令牌');
        }
        this.baseUrl = anonymous.baseUrl;
        this.rpcUrl = anonymous.rpcUrl;
        this.applyLogin(login);
      })().finally(() => {
        this.refreshPromise = undefined;
      });
    }
    await this.refreshPromise;
  }

  private adoptRpcEndpoint(endpoint: string) {
    const rpcUrl = new URL(endpoint);
    const baseUrl = new URL(this.baseUrl);
    baseUrl.protocol = rpcUrl.protocol;
    baseUrl.host = rpcUrl.host;
    this.baseUrl = normalizeRouterUrl(baseUrl.toString());
    this.rpcUrl = rpcUrl.toString();
  }

  async exec(command: string, params: string[] = []): Promise<ExecResult> {
    return this.call<ExecResult>('file', 'exec', { command, params });
  }

  async httpJson<T = JsonRecord>(
    url: string,
    init: RequestInit = {},
    timeoutMs = 6000,
  ): Promise<T> {
    const response = await fetchWithTimeout(
      url,
      {
        ...init,
        headers: {
          Accept: 'application/json',
          ...(init.headers ?? {}),
        },
      },
      timeoutMs,
    );
    const text = await response.text();
    if (!response.ok) {
      const detail = text.trim().slice(0, 160);
      throw new RouterRpcError(
        `接口返回 HTTP ${response.status}${detail ? `：${detail}` : ''}`,
        response.status,
      );
    }
    if (!text.trim()) return {} as T;
    try {
      return JSON.parse(text) as T;
    } catch {
      throw new RouterRpcError('接口返回了无法识别的数据');
    }
  }

  /**
   * LuCI 只接受自己创建的会话（含 token 字段），ubus session.login 的会话会被
   * 返回 403。这里提交 LuCI 登录表单，Cookie 由系统保存并与 WebView 共用。
   */
  async loginLuci(): Promise<void> {
    if (!this.credentials) {
      throw new RouterRpcError('当前连接没有可用于登录 LuCI 的凭据');
    }
    if (!this.luciLoginPromise) {
      const { username, password } = this.credentials;
      this.luciLoginPromise = (async () => {
        const response = await fetchWithTimeout(
          new URL('/cgi-bin/luci/', `${this.baseUrl}/`).toString(),
          {
            method: 'POST',
            credentials: 'include',
            // 登录成功返回 302，不需要继续加载 LuCI 首页。
            redirect: 'manual',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `luci_username=${encodeURIComponent(username)}&luci_password=${encodeURIComponent(password)}`,
          },
          15000,
        );
        if (response.status >= 400) {
          throw new RouterRpcError(
            `LuCI 登录失败（HTTP ${response.status}）`,
            response.status,
          );
        }
        this.luciLoginAt = Date.now();
      })().finally(() => {
        this.luciLoginPromise = undefined;
      });
    }
    await this.luciLoginPromise;
  }

  async luciGet<T = JsonRecord>(
    pathname: string,
    query: Record<string, string> = {},
    timeoutMs = 15000,
  ): Promise<T> {
    const url = new URL(pathname, `${this.baseUrl}/`);
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    const request = () =>
      fetchWithTimeout(
        url.toString(),
        {
          method: 'GET',
          credentials: 'include',
          headers: { Accept: 'application/json, text/plain, */*' },
        },
        timeoutMs,
      );
    const requestedAt = Date.now();
    let response = await request();
    if ([401, 403].includes(response.status) && this.credentials) {
      // 并发请求可能已经完成登录，此时直接重试即可。
      if (this.luciLoginAt < requestedAt) await this.loginLuci();
      response = await request();
    }
    if (!response.ok) {
      throw new RouterRpcError(
        response.status === 403
          ? '路由器拒绝了 LuCI 访问，请重新连接路由器后再试'
          : `LuCI 接口返回 HTTP ${response.status}`,
        response.status,
      );
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      return (await response.json()) as T;
    }
    return (await response.text()) as T;
  }
}
