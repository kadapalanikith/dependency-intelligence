import { parse as parseYaml } from 'yaml';
import { ParseError, type ParsedDependency } from './types.js';

interface PackageJson {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface DirectSet {
  prod: Map<string, string>;
  dev: Map<string, string>;
}

function json<T>(path: string, content: string): T {
  try {
    return JSON.parse(content) as T;
  } catch (e) {
    throw new ParseError(path, `invalid JSON (${(e as Error).message})`);
  }
}

/** Non-registry specifiers that do not describe a published npm package version. */
const LOCAL_SPEC = /^(workspace:|link:|file:|portal:|git\+|git:|github:|https?:)/;

export function readPackageJson(path: string, content: string): DirectSet {
  const pkg = json<PackageJson>(path, content);
  const prod = new Map<string, string>();
  const dev = new Map<string, string>();
  for (const [n, v] of Object.entries({ ...pkg.peerDependencies, ...pkg.optionalDependencies, ...pkg.dependencies })) {
    if (typeof v === 'string') prod.set(n, v);
  }
  for (const [n, v] of Object.entries(pkg.devDependencies ?? {})) if (typeof v === 'string' && !prod.has(n)) dev.set(n, v);
  return { prod, dev };
}

export function parsePackageJson(path: string, content: string): ParsedDependency[] {
  const { prod, dev } = readPackageJson(path, content);
  const out: ParsedDependency[] = [];
  for (const [map, isDev] of [
    [prod, false],
    [dev, true],
  ] as const) {
    for (const [name, spec] of map) {
      if (LOCAL_SPEC.test(spec)) continue;
      const npmAlias = /^npm:(.+)@([^@]+)$/.exec(spec);
      const exact = /^\d+\.\d+\.\d+(-[\w.]+)?$/.test(spec) ? spec : null;
      out.push({
        ecosystem: 'npm',
        name: npmAlias ? npmAlias[1]! : name,
        version: exact,
        constraint: npmAlias ? npmAlias[2]! : spec,
        direct: true,
        dev: isDev,
        manifestPath: path,
      });
    }
  }
  return out;
}

interface LockV2Package {
  version?: string;
  dev?: boolean;
  devOptional?: boolean;
  link?: boolean;
  resolved?: string;
  name?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}
interface LockV1Dep {
  version: string;
  dev?: boolean;
  dependencies?: Record<string, LockV1Dep>;
}
interface PackageLock {
  lockfileVersion?: number;
  packages?: Record<string, LockV2Package>;
  dependencies?: Record<string, LockV1Dep>;
}

/** package-lock.json / npm-shrinkwrap.json, lockfile versions 1, 2 and 3. */
export function parsePackageLock(path: string, content: string): ParsedDependency[] {
  const lock = json<PackageLock>(path, content);
  const out: ParsedDependency[] = [];

  if (lock.packages && (lock.lockfileVersion ?? 2) >= 2) {
    // Importers: the root ("") and workspace package directories (keys without node_modules/).
    const importers = new Map<string, Map<string, string>>();
    for (const [key, p] of Object.entries(lock.packages)) {
      if (key.includes('node_modules/')) continue;
      importers.set(key, new Map(Object.entries({ ...p.peerDependencies, ...p.optionalDependencies, ...p.devDependencies, ...p.dependencies })));
    }
    const isDirect = (key: string, name: string) => {
      for (const [dir, deps] of importers) {
        if (!deps.has(name)) continue;
        // Resolved either inside the importer's own node_modules, or hoisted to the root.
        if (key === `${dir ? `${dir}/` : ''}node_modules/${name}` || key === `node_modules/${name}`) return true;
      }
      return false;
    };
    for (const [key, p] of Object.entries(lock.packages)) {
      const idx = key.lastIndexOf('node_modules/');
      if (idx === -1 || p.link || !p.version) continue;
      // git / local file installs are not registry versions.
      if (p.resolved && /^(git|git\+|file:|github:)/.test(p.resolved)) continue;
      const name = p.name ?? key.slice(idx + 'node_modules/'.length);
      const constraint = [...importers.values()].find((d) => d.has(name))?.get(name) ?? null;
      const direct = isDirect(key, name);
      out.push({
        ecosystem: 'npm',
        name,
        version: p.version,
        constraint: direct ? constraint : null,
        direct,
        dev: !!(p.dev || p.devOptional),
        manifestPath: path,
      });
    }
    return out;
  }

  // lockfileVersion 1
  const walk = (deps: Record<string, LockV1Dep> | undefined, depth: number, direct: Set<string>) => {
    for (const [name, d] of Object.entries(deps ?? {})) {
      if (!d?.version || LOCAL_SPEC.test(d.version)) {
        walk(d?.dependencies, depth + 1, direct);
        continue;
      }
      out.push({
        ecosystem: 'npm',
        name,
        version: d.version,
        constraint: null,
        direct: depth === 0 ? (direct.size ? direct.has(name) : null) : false,
        dev: !!d.dev,
        manifestPath: path,
      });
      walk(d.dependencies, depth + 1, direct);
    }
  };
  walk(lock.dependencies, 0, new Set());
  return out;
}

/** Split `name@version` where name may be scoped. */
export function splitNameVersion(spec: string): { name: string; version: string } | null {
  const at = spec.lastIndexOf('@');
  if (at <= 0) return null;
  return { name: spec.slice(0, at), version: spec.slice(at + 1) };
}

const stripPeerSuffix = (v: string) => v.replace(/\(.*$/, '').replace(/_.+$/, '');

interface PnpmImporter {
  dependencies?: Record<string, string | { specifier?: string; version: string }>;
  devDependencies?: Record<string, string | { specifier?: string; version: string }>;
  optionalDependencies?: Record<string, string | { specifier?: string; version: string }>;
}

/** pnpm-lock.yaml lockfile versions 5.x, 6.x and 9.x. */
export function parsePnpmLock(path: string, content: string): ParsedDependency[] {
  let doc: {
    lockfileVersion?: string | number;
    importers?: Record<string, PnpmImporter>;
    packages?: Record<string, { dev?: boolean; version?: string; name?: string }>;
    snapshots?: Record<string, unknown>;
  } & PnpmImporter;
  try {
    doc = parseYaml(content, { maxAliasCount: 100 }) ?? {};
  } catch (e) {
    throw new ParseError(path, `invalid YAML (${(e as Error).message})`);
  }
  const importers: Record<string, PnpmImporter> = doc.importers ?? { '.': doc };
  const direct = new Map<string, { specifier: string | null; version: string; dev: boolean }>();
  for (const imp of Object.values(importers)) {
    for (const [field, isDev] of [
      ['dependencies', false],
      ['optionalDependencies', false],
      ['devDependencies', true],
    ] as const) {
      for (const [name, val] of Object.entries(imp[field] ?? {})) {
        const version = typeof val === 'string' ? val : val.version;
        const specifier = typeof val === 'string' ? null : (val.specifier ?? null);
        if (!version || /^(link:|file:|workspace:)/.test(version)) continue;
        const v = stripPeerSuffix(version);
        const key = `${name}@${v}`;
        if (!direct.has(key) || !isDev) direct.set(key, { specifier, version: v, dev: isDev });
      }
    }
  }

  const out = new Map<string, ParsedDependency>();
  for (const [rawKey, meta] of Object.entries(doc.packages ?? {})) {
    let key = rawKey.startsWith('/') ? rawKey.slice(1) : rawKey;
    key = stripPeerSuffix(key);
    let name: string;
    let version: string;
    if (meta?.name && meta.version) {
      name = meta.name;
      version = meta.version;
    } else {
      const nv = splitNameVersion(key);
      if (nv && /^\d/.test(nv.version)) {
        name = nv.name;
        version = nv.version;
      } else {
        // lockfile v5: /name/version or /@scope/name/version
        const slash = key.lastIndexOf('/');
        if (slash <= 0) continue;
        name = key.slice(0, slash);
        version = key.slice(slash + 1);
      }
    }
    if (!/^\d/.test(version)) continue; // tarball / git specifiers
    const d = direct.get(`${name}@${version}`);
    out.set(`${name}@${version}`, {
      ecosystem: 'npm',
      name,
      version,
      constraint: d?.specifier ?? null,
      direct: !!d,
      dev: d ? d.dev : !!meta?.dev,
      manifestPath: path,
    });
  }
  return [...out.values()];
}

/** yarn.lock — classic (v1) text format and Berry (v2+) YAML format. */
export function parseYarnLock(path: string, content: string, directNames?: Set<string>): ParsedDependency[] {
  const out = new Map<string, ParsedDependency>();
  const add = (name: string, version: string) => {
    if (!/^\d/.test(version)) return;
    out.set(`${name}@${version}`, {
      ecosystem: 'npm',
      name,
      version,
      constraint: null,
      direct: directNames ? directNames.has(name) : null,
      dev: false,
      manifestPath: path,
    });
  };
  const nameFromDescriptor = (desc: string) => {
    const d = desc.trim().replace(/^"|"$/g, '');
    const at = d.indexOf('@', 1);
    return at === -1 ? d : d.slice(0, at);
  };

  if (/^__metadata:/m.test(content)) {
    let doc: Record<string, { version?: string; resolution?: string; linkType?: string }>;
    try {
      doc = parseYaml(content) ?? {};
    } catch (e) {
      throw new ParseError(path, `invalid YAML (${(e as Error).message})`);
    }
    for (const [key, entry] of Object.entries(doc)) {
      if (key === '__metadata' || !entry?.version) continue;
      if (entry.resolution && !/@npm:/.test(entry.resolution)) continue; // workspace:, patch:, git
      const first = key.split(',')[0]!;
      add(nameFromDescriptor(first), entry.version);
    }
    return [...out.values()];
  }

  let currentNames: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    if (!line || line.startsWith('#')) continue;
    if (!/^\s/.test(line) && line.endsWith(':')) {
      currentNames = line
        .slice(0, -1)
        .split(',')
        .map((d) => nameFromDescriptor(d));
      continue;
    }
    const m = /^\s+version:?\s+"?([^"\s]+)"?/.exec(line);
    if (m && currentNames.length) {
      for (const n of new Set(currentNames)) add(n, m[1]!);
      currentNames = [];
    }
  }
  return [...out.values()];
}
