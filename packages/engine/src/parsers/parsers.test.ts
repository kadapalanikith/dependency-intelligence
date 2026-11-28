import { describe, expect, it } from 'vitest';
import {
  extractDependencies,
  isSupportedManifest,
  parsePackageJson,
  parsePackageLock,
  parsePnpmLock,
  parsePoetryLock,
  parsePyproject,
  parseRequirementsTxt,
  parseYarnLock,
} from './index.js';

const find = (deps: { name: string }[], name: string) => deps.find((d) => d.name === name);

describe('package.json', () => {
  it('extracts direct deps with constraints and skips local specifiers', () => {
    const deps = parsePackageJson(
      'package.json',
      JSON.stringify({
        dependencies: { express: '^4.18.2', lodash: '4.17.21', local: 'workspace:*', gitdep: 'github:a/b', aliased: 'npm:react@^18.0.0' },
        devDependencies: { vitest: '~1.0.0' },
      }),
    );
    expect(find(deps, 'express')).toMatchObject({ constraint: '^4.18.2', version: null, direct: true, dev: false });
    expect(find(deps, 'lodash')).toMatchObject({ version: '4.17.21' });
    expect(find(deps, 'vitest')).toMatchObject({ dev: true });
    expect(find(deps, 'react')).toMatchObject({ constraint: '^18.0.0' });
    expect(find(deps, 'local')).toBeUndefined();
    expect(find(deps, 'gitdep')).toBeUndefined();
  });
});

describe('package-lock.json', () => {
  it('v3: distinguishes direct and transitive, handles nested and scoped', () => {
    const lock = {
      lockfileVersion: 3,
      packages: {
        '': { dependencies: { express: '^4.18.2' }, devDependencies: { '@types/node': '^20.0.0' } },
        'node_modules/express': { version: '4.18.2' },
        'node_modules/body-parser': { version: '1.20.1' },
        'node_modules/@types/node': { version: '20.1.0', dev: true },
        'node_modules/express/node_modules/debug': { version: '2.6.9' },
        'node_modules/linked': { link: true, resolved: 'packages/linked' },
        'node_modules/gitpkg': { version: '1.0.0', resolved: 'git+ssh://git@github.com/a/b.git' },
      },
    };
    const deps = parsePackageLock('package-lock.json', JSON.stringify(lock));
    expect(find(deps, 'express')).toMatchObject({ version: '4.18.2', direct: true, constraint: '^4.18.2' });
    expect(find(deps, 'body-parser')).toMatchObject({ version: '1.20.1', direct: false });
    expect(find(deps, '@types/node')).toMatchObject({ direct: true, dev: true });
    expect(find(deps, 'debug')).toMatchObject({ version: '2.6.9', direct: false });
    expect(find(deps, 'linked')).toBeUndefined();
    expect(find(deps, 'gitpkg')).toBeUndefined();
  });

  it('v3 workspaces: deps of workspace packages are direct', () => {
    const lock = {
      lockfileVersion: 3,
      packages: {
        '': { workspaces: ['packages/*'] },
        'packages/app': { dependencies: { react: '^18.2.0' } },
        'node_modules/react': { version: '18.2.0' },
        'node_modules/loose-envify': { version: '1.4.0' },
      },
    };
    const deps = parsePackageLock('package-lock.json', JSON.stringify(lock));
    expect(find(deps, 'react')?.direct).toBe(true);
    expect(find(deps, 'loose-envify')?.direct).toBe(false);
  });

  it('v1: walks nested dependencies', () => {
    const lock = {
      lockfileVersion: 1,
      dependencies: { a: { version: '1.0.0', dependencies: { b: { version: '2.0.0' } } } },
    };
    const deps = parsePackageLock('package-lock.json', JSON.stringify(lock));
    expect(find(deps, 'a')).toMatchObject({ version: '1.0.0', direct: null });
    expect(find(deps, 'b')).toMatchObject({ version: '2.0.0', direct: false });
  });

  it('rejects invalid JSON with a ParseError', () => {
    expect(() => parsePackageLock('package-lock.json', '{nope')).toThrow(/invalid JSON/);
  });
});

describe('pnpm-lock.yaml', () => {
  it('v9 format', () => {
    const y = `lockfileVersion: '9.0'
importers:
  .:
    dependencies:
      react:
        specifier: ^18.2.0
        version: 18.2.0
      '@scope/pkg':
        specifier: 1.0.0
        version: 1.0.0(react@18.2.0)
      local:
        specifier: workspace:*
        version: link:../local
    devDependencies:
      typescript:
        specifier: ~5.4.0
        version: 5.4.5
packages:
  react@18.2.0:
    resolution: {integrity: sha512-x}
  loose-envify@1.4.0:
    resolution: {integrity: sha512-y}
  '@scope/pkg@1.0.0':
    resolution: {integrity: sha512-z}
  typescript@5.4.5:
    resolution: {integrity: sha512-w}
`;
    const deps = parsePnpmLock('pnpm-lock.yaml', y);
    expect(find(deps, 'react')).toMatchObject({ version: '18.2.0', direct: true, constraint: '^18.2.0' });
    expect(find(deps, 'loose-envify')).toMatchObject({ direct: false });
    expect(find(deps, '@scope/pkg')).toMatchObject({ version: '1.0.0', direct: true });
    expect(find(deps, 'typescript')).toMatchObject({ dev: true, direct: true });
    expect(find(deps, 'local')).toBeUndefined();
  });

  it('v6 format with leading slash keys', () => {
    const y = `lockfileVersion: '6.0'
dependencies:
  lodash:
    specifier: ^4.17.0
    version: 4.17.21
packages:
  /lodash@4.17.21:
    resolution: {integrity: sha512-x}
    dev: false
  /@babel/core@7.22.0:
    resolution: {integrity: sha512-x}
    dev: true
`;
    const deps = parsePnpmLock('pnpm-lock.yaml', y);
    expect(find(deps, 'lodash')).toMatchObject({ version: '4.17.21', direct: true });
    expect(find(deps, '@babel/core')).toMatchObject({ version: '7.22.0', direct: false, dev: true });
  });

  it('v5 format with slash-separated versions', () => {
    const y = `lockfileVersion: 5.4
dependencies:
  lodash: 4.17.21
packages:
  /lodash/4.17.21:
    resolution: {integrity: sha512-x}
  /@types/node/18.0.0:
    resolution: {integrity: sha512-x}
`;
    const deps = parsePnpmLock('pnpm-lock.yaml', y);
    expect(find(deps, 'lodash')).toMatchObject({ version: '4.17.21', direct: true });
    expect(find(deps, '@types/node')).toMatchObject({ version: '18.0.0', direct: false });
  });
});

describe('yarn.lock', () => {
  it('classic v1', () => {
    const y = `# THIS IS AN AUTOGENERATED FILE.
# yarn lockfile v1


"@babel/code-frame@^7.0.0", "@babel/code-frame@^7.10.4":
  version "7.12.13"
  resolved "https://registry.yarnpkg.com/@babel/code-frame/-/code-frame-7.12.13.tgz"

lodash@^4.17.20:
  version "4.17.21"
`;
    const deps = parseYarnLock('yarn.lock', y, new Set(['lodash']));
    expect(find(deps, '@babel/code-frame')).toMatchObject({ version: '7.12.13', direct: false });
    expect(find(deps, 'lodash')).toMatchObject({ version: '4.17.21', direct: true });
    expect(deps).toHaveLength(2);
  });

  it('berry (v2+)', () => {
    const y = `__metadata:
  version: 6
  cacheKey: 8

"lodash@npm:^4.17.20":
  version: 4.17.21
  resolution: "lodash@npm:4.17.21"

"my-app@workspace:.":
  version: 0.0.0-use.local
  resolution: "my-app@workspace:."

"@scope/a@npm:1.0.0, @scope/a@npm:^1.0.0":
  version: 1.0.0
  resolution: "@scope/a@npm:1.0.0"
`;
    const deps = parseYarnLock('yarn.lock', y);
    expect(find(deps, 'lodash')?.version).toBe('4.17.21');
    expect(find(deps, '@scope/a')?.version).toBe('1.0.0');
    expect(find(deps, 'my-app')).toBeUndefined();
  });
});

describe('requirements.txt', () => {
  it('parses pins, ranges, extras, markers, hashes and skips options/URLs', () => {
    const txt = `# comment
Django==4.2.1
requests[socks]>=2.28,<3 ; python_version >= "3.8"
Flask_Login ~= 0.6
numpy===1.26.0 \\
    --hash=sha256:abc
-r base.txt
-e git+https://github.com/a/b.git#egg=b
https://example.com/pkg.whl
pkg @ https://example.com/pkg.tar.gz
`;
    const deps = parseRequirementsTxt('requirements.txt', txt);
    expect(find(deps, 'django')).toMatchObject({ version: '4.2.1', constraint: '==4.2.1', direct: true });
    expect(find(deps, 'requests')).toMatchObject({ version: null, constraint: '>=2.28,<3' });
    expect(find(deps, 'flask-login')).toMatchObject({ constraint: '~=0.6' });
    expect(find(deps, 'numpy')).toMatchObject({ version: '1.26.0' });
    expect(deps).toHaveLength(4);
  });

  it('pip-compile annotations distinguish direct and transitive', () => {
    const txt = `certifi==2023.7.22
    # via requests
requests==2.31.0
    # via -r requirements.in
urllib3==2.0.4
    # via
    #   requests
    #   -r requirements.in
idna==3.4
    # via requests
`;
    const deps = parseRequirementsTxt('requirements.txt', txt);
    expect(find(deps, 'requests')?.direct).toBe(true);
    expect(find(deps, 'certifi')?.direct).toBe(false);
    expect(find(deps, 'urllib3')?.direct).toBe(true);
    expect(find(deps, 'idna')?.direct).toBe(false);
  });
});

describe('pyproject.toml', () => {
  it('PEP 621 and dependency groups', () => {
    const t = `[project]
name = "app"
dependencies = ["fastapi>=0.100", "pydantic==2.5.0", "uvicorn[standard]"]
[project.optional-dependencies]
redis = ["redis>=5"]
[dependency-groups]
test = ["pytest>=8"]
`;
    const deps = parsePyproject('pyproject.toml', t);
    expect(find(deps, 'fastapi')).toMatchObject({ constraint: '>=0.100', version: null, dev: false });
    expect(find(deps, 'pydantic')).toMatchObject({ version: '2.5.0' });
    expect(find(deps, 'uvicorn')).toMatchObject({ constraint: null });
    expect(find(deps, 'redis')).toBeTruthy();
    expect(find(deps, 'pytest')).toMatchObject({ dev: true });
  });

  it('Poetry tables, skips python and git/path deps', () => {
    const t = `[tool.poetry.dependencies]
python = "^3.11"
Django = "^4.2"
celery = { version = "^5.3", extras = ["redis"] }
mylib = { git = "https://github.com/a/b.git" }
[tool.poetry.group.dev.dependencies]
black = "^23.0"
`;
    const deps = parsePyproject('pyproject.toml', t);
    expect(find(deps, 'python')).toBeUndefined();
    expect(find(deps, 'django')).toMatchObject({ constraint: '^4.2' });
    expect(find(deps, 'celery')).toMatchObject({ constraint: '^5.3' });
    expect(find(deps, 'mylib')).toBeUndefined();
    expect(find(deps, 'black')).toMatchObject({ dev: true });
  });
});

describe('poetry.lock', () => {
  it('extracts locked versions and resolves direct-ness from pyproject', () => {
    const t = `[[package]]
name = "Django"
version = "4.2.7"

[[package]]
name = "asgiref"
version = "3.7.2"

[[package]]
name = "local-pkg"
version = "0.1.0"
[package.source]
type = "directory"
url = "../local"
`;
    const deps = parsePoetryLock('poetry.lock', t, new Map([['django', false]]));
    expect(find(deps, 'django')).toMatchObject({ version: '4.2.7', direct: true });
    expect(find(deps, 'asgiref')).toMatchObject({ direct: false });
    expect(find(deps, 'local-pkg')).toBeUndefined();
  });
});

describe('extractDependencies (combiner)', () => {
  it('lockfile wins for versions; manifest supplies constraints and direct-ness', () => {
    const r = extractDependencies([
      { path: 'package.json', content: JSON.stringify({ dependencies: { a: '^1.0.0' } }) },
      {
        path: 'yarn.lock',
        content: 'a@^1.0.0:\n  version "1.2.0"\n\nb@^2.0.0:\n  version "2.1.0"\n',
      },
      { path: 'api/requirements.txt', content: 'flask==3.0.0\n' },
      { path: 'api/pyproject.toml', content: '[project]\ndependencies=["flask>=3"]\n' },
    ]);
    expect(r.errors).toEqual([]);
    expect(r.dependencies.find((d) => d.name === 'a')).toMatchObject({ version: '1.2.0', direct: true, constraint: '^1.0.0', manifestPath: 'yarn.lock' });
    expect(r.dependencies.find((d) => d.name === 'b')).toMatchObject({ direct: false });
    expect(r.dependencies.filter((d) => d.name === 'flask')).toHaveLength(2);
    expect(r.filesUsed).toEqual(['api/pyproject.toml', 'api/requirements.txt', 'package.json', 'yarn.lock']);
  });

  it('sub-package manifests covered by a root lockfile are not double counted', () => {
    const r = extractDependencies([
      { path: 'pnpm-lock.yaml', content: "lockfileVersion: '9.0'\nimporters:\n  packages/web:\n    dependencies:\n      next:\n        specifier: ^14.0.0\n        version: 14.1.0\npackages:\n  next@14.1.0:\n    resolution: {integrity: x}\n" },
      { path: 'packages/web/package.json', content: JSON.stringify({ dependencies: { next: '^14.0.0' } }) },
    ]);
    expect(r.dependencies.filter((d) => d.name === 'next')).toHaveLength(1);
    expect(r.dependencies[0]).toMatchObject({ version: '14.1.0', direct: true });
  });

  it('records parse errors without failing the whole scan', () => {
    const r = extractDependencies([
      { path: 'package-lock.json', content: '{broken' },
      { path: 'package.json', content: JSON.stringify({ dependencies: { a: '^1.0.0' } }) },
    ]);
    expect(r.errors).toHaveLength(1);
    expect(r.dependencies.find((d) => d.name === 'a')).toMatchObject({ version: null, constraint: '^1.0.0' });
  });

  it('ignores node_modules and unsupported files', () => {
    expect(isSupportedManifest('node_modules/x/package.json')).toBe(false);
    expect(isSupportedManifest('requirements-dev.txt')).toBe(true);
    expect(isSupportedManifest('requirements/prod.txt')).toBe(true);
    expect(isSupportedManifest('src/index.ts')).toBe(false);
  });
});
