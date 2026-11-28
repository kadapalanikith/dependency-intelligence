import type { Ecosystem } from '@di/shared-types';

export interface ParsedDependency {
  ecosystem: Ecosystem;
  /** Normalised name (npm: as-is; PyPI: PEP 503 normalised). */
  name: string;
  /** Exact installed/resolved version, when the file pins one. */
  version: string | null;
  /** Declared constraint from a manifest (e.g. `^1.2.0`, `>=2,<3`). */
  constraint: string | null;
  /** true = direct, false = transitive, null = not determinable from the available files. */
  direct: boolean | null;
  dev: boolean;
  /** Repository-relative path of the file that provided this record. */
  manifestPath: string;
}

export interface ManifestFile {
  path: string;
  content: string;
}

export class ParseError extends Error {
  constructor(
    public readonly path: string,
    message: string,
  ) {
    super(`${path}: ${message}`);
  }
}

export const NPM_FILES = ['package.json', 'package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'yarn.lock'] as const;
export const PYPI_FILES = ['requirements.txt', 'pyproject.toml', 'poetry.lock'] as const;
/** requirements files often have suffixed names (requirements-dev.txt, requirements/prod.txt). */
export const REQUIREMENTS_RE = /(^|\/)requirements([-_.][\w.-]+)?\.txt$|(^|\/)requirements\/[\w.-]+\.txt$/;

export const SUPPORTED_FILE_RE = new RegExp(
  `(^|/)(${[...NPM_FILES, ...PYPI_FILES].map((f) => f.replace(/[.]/g, '\\.')).join('|')})$`,
);

export function isSupportedManifest(path: string): boolean {
  if (/(^|\/)node_modules\//.test(path)) return false;
  return SUPPORTED_FILE_RE.test(path) || REQUIREMENTS_RE.test(path);
}

export const basename = (p: string) => p.slice(p.lastIndexOf('/') + 1);
export const dirname = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

/** PEP 503 name normalisation. */
export const normalizePyPIName = (name: string) => name.toLowerCase().replace(/[-_.]+/g, '-');
