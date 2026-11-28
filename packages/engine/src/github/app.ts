import { createPrivateKey, type KeyObject } from 'node:crypto';
import { SignJWT } from 'jose';

const API = 'https://api.github.com';
const UA = 'dependency-intelligence';

export class GitHubApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(`GitHub API ${status}: ${message}`);
  }
}

export interface GitHubAppConfig {
  appId: string;
  privateKeyPem: string;
  clientId?: string;
  clientSecret?: string;
  fetch?: typeof fetch;
}

export interface GitHubRepo {
  id: number;
  full_name: string;
  default_branch: string;
  private: boolean;
  html_url: string;
  archived: boolean;
}

/**
 * Minimal GitHub App client. Installation access tokens are short-lived (1 hour), cached in
 * memory only, and never persisted or returned to clients.
 */
export class GitHubAppClient {
  private readonly key: KeyObject;
  private readonly f: typeof fetch;
  private readonly tokenCache = new Map<string, { token: string; expiresAt: number }>();

  constructor(private readonly cfg: GitHubAppConfig) {
    // createPrivateKey accepts both PKCS#1 (GitHub's format) and PKCS#8 PEMs.
    this.key = createPrivateKey(cfg.privateKeyPem);
    this.f = cfg.fetch ?? fetch;
  }

  async appJwt(): Promise<string> {
    const now = Math.floor(Date.now() / 1000);
    return new SignJWT({})
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(this.cfg.appId)
      .setIssuedAt(now - 60)
      .setExpirationTime(now + 9 * 60)
      .sign(this.key);
  }

  private async call<T>(path: string, init: RequestInit & { token: string }): Promise<{ data: T; headers: Headers }> {
    const res = await this.f(path.startsWith('http') ? path : `${API}${path}`, {
      ...init,
      headers: {
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': UA,
        authorization: `Bearer ${init.token}`,
        ...(init.headers ?? {}),
      },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new GitHubApiError(res.status, body.slice(0, 300) || res.statusText);
    }
    return { data: (res.status === 204 ? undefined : await res.json()) as T, headers: res.headers };
  }

  async getInstallation(installationId: string) {
    const { data } = await this.call<{ id: number; account: { login: string; type: string }; suspended_at: string | null }>(
      `/app/installations/${encodeURIComponent(installationId)}`,
      { token: await this.appJwt() },
    );
    return data;
  }

  async installationToken(installationId: string): Promise<string> {
    const cached = this.tokenCache.get(installationId);
    if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached.token;
    const { data } = await this.call<{ token: string; expires_at: string }>(
      `/app/installations/${encodeURIComponent(installationId)}/access_tokens`,
      { method: 'POST', token: await this.appJwt() },
    );
    this.tokenCache.set(installationId, { token: data.token, expiresAt: Date.parse(data.expires_at) });
    return data.token;
  }

  /** All repositories the installation can access (paginated). */
  async listInstallationRepos(installationId: string): Promise<GitHubRepo[]> {
    const token = await this.installationToken(installationId);
    const out: GitHubRepo[] = [];
    for (let page = 1; page <= 50; page++) {
      const { data } = await this.call<{ repositories: GitHubRepo[]; total_count: number }>(`/installation/repositories?per_page=100&page=${page}`, { token });
      out.push(...data.repositories);
      if (data.repositories.length < 100) break;
    }
    return out;
  }

  /** Exchange the OAuth `code` from the post-install redirect for a user-to-server token. */
  async exchangeOAuthCode(code: string): Promise<string> {
    if (!this.cfg.clientId || !this.cfg.clientSecret) throw new Error('GitHub OAuth client credentials are not configured');
    const res = await this.f('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': UA },
      body: JSON.stringify({ client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret, code }),
    });
    const data = (await res.json()) as { access_token?: string; error?: string };
    if (!res.ok || !data.access_token) throw new GitHubApiError(res.status, data.error ?? 'OAuth exchange failed');
    return data.access_token;
  }

  /** Installation ids of this App that the user (by OAuth token) can access. */
  async userInstallationIds(userToken: string): Promise<string[]> {
    const ids: string[] = [];
    for (let page = 1; page <= 10; page++) {
      const { data } = await this.call<{ installations: { id: number }[] }>(`/user/installations?per_page=100&page=${page}`, { token: userToken });
      ids.push(...data.installations.map((i) => String(i.id)));
      if (data.installations.length < 100) break;
    }
    return ids;
  }

  async getCommitSha(installationId: string, fullName: string, ref: string): Promise<string> {
    const token = await this.installationToken(installationId);
    const { data } = await this.call<{ sha: string }>(`/repos/${fullName}/commits/${encodeURIComponent(ref)}`, { token });
    return data.sha;
  }

  /** Recursive tree listing at a commit — paths and blob shas only, no file contents. */
  async listTree(installationId: string, fullName: string, sha: string): Promise<{ path: string; sha: string; size?: number; type: string }[]> {
    const token = await this.installationToken(installationId);
    const { data } = await this.call<{ tree: { path: string; sha: string; size?: number; type: string }[]; truncated: boolean }>(
      `/repos/${fullName}/git/trees/${encodeURIComponent(sha)}?recursive=1`,
      { token },
    );
    return data.tree;
  }

  /** Fetch a single blob's content (used only for supported manifest/lockfile paths). */
  async getBlob(installationId: string, fullName: string, blobSha: string): Promise<string> {
    const token = await this.installationToken(installationId);
    const { data } = await this.call<{ content: string; encoding: string }>(`/repos/${fullName}/git/blobs/${blobSha}`, { token });
    return data.encoding === 'base64' ? Buffer.from(data.content, 'base64').toString('utf8') : data.content;
  }
}
