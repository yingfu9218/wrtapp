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

  constructor(
    baseUrl: string,
    private session = '00000000000000000000000000000000',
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
    const login = await anonymous.call<LoginResult>('session', 'login', {
      username,
      password,
    });
    if (!login.ubus_rpc_session) {
      throw new RouterRpcError('登录响应中没有会话令牌');
    }
    return {
      client: new UbusClient(
        anonymous.baseUrl,
        login.ubus_rpc_session,
        anonymous.rpcUrl,
      ),
      login,
    };
  }

  get sessionId(): string {
    return this.session;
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
        const message =
          code === 6
            ? '当前会话没有执行此操作的权限，或登录会话已过期'
            : `OpenWrt ubus 调用失败（错误码 ${code}）`;
        throw new RouterRpcError(message, response.status, code);
      }
      return (result ?? {}) as T;
    }

    throw (
      lastError ??
      new RouterRpcError('找不到可用的 OpenWrt ubus 或 LuCI RPC 接口')
    );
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

  async luciGet<T = JsonRecord>(
    pathname: string,
    query: Record<string, string> = {},
  ): Promise<T> {
    const url = new URL(pathname, `${this.baseUrl}/`);
    Object.entries(query).forEach(([key, value]) => url.searchParams.set(key, value));
    const response = await fetchWithTimeout(url.toString(), {
      method: 'GET',
      headers: {
        Accept: 'application/json, text/plain, */*',
        Cookie: `sysauth_http=${this.session}; sysauth_https=${this.session}`,
      },
    }, 15000);
    if (!response.ok) {
      throw new RouterRpcError(
        `LuCI 接口返回 HTTP ${response.status}`,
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
