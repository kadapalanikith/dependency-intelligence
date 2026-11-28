import {
  parsePackageJson,
  parsePackageLock,
  parsePnpmLock,
  parseYarnLock,
  readPackageJson,
} from './npm.js';
import { parsePoetryLock, parsePyproject, parseRequirementsTxt } from './python.js';
import {
  basename,
  dirname,
  isSupportedManifest,
  ParseError,
  REQUIREMENTS_RE,
  type ManifestFile,
  type ParsedDependency,
} from './types.js';

export * from './types.js';
export * from './npm.js';
export * from './python.js';

export interface ExtractionResult {
  dependencies: ParsedDependency[];
  filesUsed: string[];
  errors: { path: string; message: string }[];
}

const NPM_LOCK_PRIORITY = ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock'];

/**
 * Combine manifests and lockfiles into a single dependency list.
 *
 * Rules:
 *  - A lockfile is authoritative for installed versions (and transitive deps) in its directory
 *    and, for npm/pnpm workspaces, in sub-directories.
 *  - A manifest without a covering lockfile contributes its declared constraints only
 *    (version is null unless pinned exactly).
 *  - Manifests are used to decide direct vs transitive when a lockfile cannot tell.
 */
export function extractDependencies(files: ManifestFile[]): ExtractionResult {
  const errors: { path: string; message: string }[] = [];
  const used = new Set<string>();
  const out: ParsedDependency[] = [];
  const byPath = new Map(files.filter((f) => isSupportedManifest(f.path)).map((f) => [f.path, f]));
  const dirs = new Map<string, Map<string, ManifestFile>>();
  for (const f of byPath.values()) {
    const d = dirname(f.path);
    if (!dirs.has(d)) dirs.set(d, new Map());
    dirs.get(d)!.set(REQUIREMENTS_RE.test(f.path) ? `req:${f.path}` : basename(f.path), f);
  }

  const safe = <T>(path: string, fn: () => T, fallback: T): T => {
    try {
      const r = fn();
      used.add(path);
      return r;
    } catch (e) {
      errors.push({ path, message: e instanceof ParseError ? e.message : `${path}: ${(e as Error).message}` });
      return fallback;
    }
  };

  // ---- npm ----
  const npmLockDirs: string[] = [];
  for (const [dir, group] of dirs) {
    if (NPM_LOCK_PRIORITY.some((n) => group.has(n))) npmLockDirs.push(dir);
  }
  const coveredByAncestorLock = (dir: string) =>
    npmLockDirs.some((ld) => ld !== dir && (ld === '' || dir.startsWith(`${ld}/`)));

  for (const [dir, group] of dirs) {
    const pkg = group.get('package.json');
    const direct = pkg ? safe(pkg.path, () => readPackageJson(pkg.path, pkg.content), null) : null;
    const directNames = direct ? new Set([...direct.prod.keys(), ...direct.dev.keys()]) : undefined;
    const lockName = NPM_LOCK_PRIORITY.find((n) => group.has(n));
    if (lockName) {
      const lock = group.get(lockName)!;
      const parsed = safe(
        lock.path,
        () => {
          switch (lockName) {
            case 'pnpm-lock.yaml':
              return parsePnpmLock(lock.path, lock.content);
            case 'yarn.lock':
              return parseYarnLock(lock.path, lock.content, directNames);
            default:
              return parsePackageLock(lock.path, lock.content);
          }
        },
        null,
      );
      if (parsed) {
        for (const d of parsed) {
          if (d.direct === null && directNames) d.direct = directNames.has(d.name);
          if (d.direct && direct) {
            d.constraint ??= direct.prod.get(d.name) ?? direct.dev.get(d.name) ?? null;
            if (direct.dev.has(d.name) && !direct.prod.has(d.name)) d.dev = true;
          }
        }
        out.push(...parsed);
        if (pkg) used.add(pkg.path);
        continue;
      }
    }
    if (pkg && !coveredByAncestorLock(dir)) {
      out.push(...safe(pkg.path, () => parsePackageJson(pkg.path, pkg.content), []));
    } else if (pkg) {
      used.add(pkg.path);
    }
  }

  // ---- PyPI ----
  for (const group of dirs.values()) {
    const pyproject = group.get('pyproject.toml');
    const declared = pyproject ? safe(pyproject.path, () => parsePyproject(pyproject.path, pyproject.content), []) : [];
    const poetryLock = group.get('poetry.lock');
    if (poetryLock) {
      const names = declared.length ? new Map(declared.map((d) => [d.name, d.dev])) : undefined;
      const locked = safe(poetryLock.path, () => parsePoetryLock(poetryLock.path, poetryLock.content, names), null);
      if (locked) {
        const constraints = new Map(declared.map((d) => [d.name, d.constraint]));
        for (const l of locked) if (l.direct) l.constraint = constraints.get(l.name) ?? null;
        out.push(...locked);
      } else {
        out.push(...declared);
      }
    } else {
      out.push(...declared);
    }
    for (const [key, f] of group) {
      if (key.startsWith('req:')) out.push(...safe(f.path, () => parseRequirementsTxt(f.path, f.content), []));
    }
  }

  // Deduplicate identical records (same package+version from the same file).
  const seen = new Set<string>();
  const dependencies = out.filter((d) => {
    const k = `${d.ecosystem}|${d.name}|${d.version ?? ''}|${d.manifestPath}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { dependencies, filesUsed: [...used].sort(), errors };
}
