import { parse as parseToml } from 'smol-toml';
import { normalizePyPIName, ParseError, type ParsedDependency } from './types.js';

/** PEP 508 requirement: name [extras] (spec) ; markers */
const REQ_RE = /^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*\(?\s*([^;]*?)\s*\)?\s*(;.*)?$/;

export interface Requirement {
  name: string;
  constraint: string | null;
  pinned: string | null;
}

export function parseRequirementSpec(raw: string): Requirement | null {
  const line = raw.trim();
  if (!line) return null;
  // Direct references (name @ url) are not registry versions.
  if (/^[A-Za-z0-9._-]+(\[[^\]]*\])?\s*@\s*\S+/.test(line)) return null;
  const m = REQ_RE.exec(line);
  if (!m) return null;
  const spec = (m[3] ?? '').replace(/\s+/g, '');
  const pin = /^===?([A-Za-z0-9.!+_-]+)$/.exec(spec);
  return {
    name: normalizePyPIName(m[1]!),
    constraint: spec || null,
    pinned: pin && !pin[1]!.includes('*') ? pin[1]! : null,
  };
}

/**
 * requirements.txt (pip format). Supports pip-compile output: entries annotated only with
 * `# via <package>` are transitive; `# via -r <file>` entries are direct.
 */
export function parseRequirementsTxt(path: string, content: string): ParsedDependency[] {
  const lines = content.split(/\r?\n/);
  const hasViaAnnotations = lines.some((l) => /^\s*#\s+via\b/.test(l));
  const out: ParsedDependency[] = [];
  const dev = /dev|test|lint/i.test(path);

  // Join backslash continuations first.
  const logical: { text: string; index: number }[] = [];
  let buf = '';
  let start = 0;
  lines.forEach((l, i) => {
    if (!buf) start = i;
    if (l.endsWith('\\')) {
      buf += l.slice(0, -1) + ' ';
      return;
    }
    logical.push({ text: buf + l, index: start });
    buf = '';
  });

  for (let i = 0; i < logical.length; i++) {
    const { text } = logical[i]!;
    const withoutComment = text.replace(/(^|\s)#.*$/, '').trim();
    if (!withoutComment || withoutComment.startsWith('-')) continue; // -r, -e, -c, --index-url, ...
    if (/^(https?|git\+|file):/.test(withoutComment) || withoutComment.startsWith('.') || withoutComment.startsWith('/')) continue;
    const spec = withoutComment.replace(/\s--hash=\S+/g, '');
    const req = parseRequirementSpec(spec);
    if (!req) continue;

    let direct: boolean | null = true;
    if (hasViaAnnotations) {
      const via: string[] = [];
      for (let j = i + 1; j < logical.length; j++) {
        const t = logical[j]!.text.trim();
        if (!t.startsWith('#')) break;
        const m = /^#\s+(?:via\s+)?(.+)$/.exec(t);
        if (m) via.push(m[1]!.trim());
      }
      direct = via.length === 0 ? null : via.some((v) => v.startsWith('-r') || v.startsWith('-c') || v.endsWith('.in') || v.endsWith('.toml'));
    }
    out.push({
      ecosystem: 'PyPI',
      name: req.name,
      version: req.pinned,
      constraint: req.constraint,
      direct,
      dev,
      manifestPath: path,
    });
  }
  return out;
}

function toml(path: string, content: string): Record<string, unknown> {
  try {
    return parseToml(content) as Record<string, unknown>;
  } catch (e) {
    throw new ParseError(path, `invalid TOML (${(e as Error).message})`);
  }
}

type Tbl = Record<string, unknown>;
const tbl = (v: unknown): Tbl => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Tbl) : {});

/** Poetry constraint value: "^1.2" or { version = "^1.2", optional = true } or git/path tables. */
function poetryConstraint(v: unknown): string | null | undefined {
  if (typeof v === 'string') return v;
  const t = tbl(v);
  if (t.git || t.path || t.url) return undefined; // not a registry dependency
  return typeof t.version === 'string' ? t.version : null;
}

/** pyproject.toml — PEP 621 [project], PEP 735 [dependency-groups], and Poetry tables. */
export function parsePyproject(path: string, content: string): ParsedDependency[] {
  const doc = toml(path, content);
  const out = new Map<string, ParsedDependency>();
  const push = (name: string, constraint: string | null, dev: boolean) => {
    const n = normalizePyPIName(name);
    if (n === 'python') return;
    const exact = constraint && /^==?\d[\w.!+-]*$/.test(constraint) ? constraint.replace(/^==?/, '') : null;
    const existing = out.get(n);
    if (existing && !existing.dev) return;
    out.set(n, { ecosystem: 'PyPI', name: n, version: exact, constraint, direct: true, dev, manifestPath: path });
  };

  const project = tbl(doc.project);
  for (const r of (project.dependencies as unknown[]) ?? []) {
    if (typeof r !== 'string') continue;
    const req = parseRequirementSpec(r);
    if (req) push(req.name, req.constraint, false);
  }
  for (const group of Object.values(tbl(project['optional-dependencies']))) {
    for (const r of (group as unknown[]) ?? []) {
      const req = typeof r === 'string' ? parseRequirementSpec(r) : null;
      if (req) push(req.name, req.constraint, false);
    }
  }
  for (const group of Object.values(tbl(doc['dependency-groups']))) {
    for (const r of (Array.isArray(group) ? group : []) as unknown[]) {
      const req = typeof r === 'string' ? parseRequirementSpec(r) : null;
      if (req) push(req.name, req.constraint, true);
    }
  }

  const poetry = tbl(tbl(doc.tool).poetry);
  const poetryTables: [Tbl, boolean][] = [
    [tbl(poetry.dependencies), false],
    [tbl(poetry['dev-dependencies']), true],
    ...Object.values(tbl(poetry.group)).map((g) => [tbl(tbl(g).dependencies), true] as [Tbl, boolean]),
  ];
  for (const [table, dev] of poetryTables) {
    for (const [name, v] of Object.entries(table)) {
      const c = poetryConstraint(v);
      if (c === undefined) continue;
      push(name, c, dev);
    }
  }
  return [...out.values()];
}

/** poetry.lock — every [[package]] entry; direct-ness resolved against pyproject when available. */
export function parsePoetryLock(path: string, content: string, directNames?: Map<string, boolean>): ParsedDependency[] {
  const doc = toml(path, content);
  const out: ParsedDependency[] = [];
  for (const p of (doc.package as Tbl[]) ?? []) {
    if (typeof p.name !== 'string' || typeof p.version !== 'string') continue;
    const source = tbl(p.source);
    if (source.type === 'git' || source.type === 'directory' || source.type === 'file' || source.type === 'url') continue;
    const name = normalizePyPIName(p.name);
    const directDev = directNames?.get(name);
    out.push({
      ecosystem: 'PyPI',
      name,
      version: p.version,
      constraint: null,
      direct: directNames ? directDev !== undefined : null,
      dev: directDev ?? p.category === 'dev',
      manifestPath: path,
    });
  }
  return out;
}
