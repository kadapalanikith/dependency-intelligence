/**
 * Seed script.
 *  - Always: upserts the provider status catalog (real, verified public status APIs).
 *  - Development only (NODE_ENV !== 'production' and SEED_DEMO !== 'false'): creates a demo
 *    user and an organization explicitly named as sample data. Its services point at real
 *    public endpoints and its manual dependencies are real package versions, so all
 *    monitoring/vulnerability data shown for it is produced by the real pipeline.
 */
import { config } from 'dotenv';
import { fileURLToPath } from 'node:url';
import argon2 from 'argon2';
import { PROVIDERS } from '@di/engine';
import { createPrismaClient } from './index.js';

config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const prisma = createPrismaClient({ databaseUrl: url });

async function main() {
  for (const p of PROVIDERS) {
    await prisma.provider.upsert({
      where: { slug: p.slug },
      create: { slug: p.slug, name: p.name, baseUrl: p.baseUrl, homepage: p.homepage, format: p.format },
      update: { name: p.name, baseUrl: p.baseUrl, homepage: p.homepage, format: p.format },
    });
  }
  console.log(`providers: ${PROVIDERS.length}`);

  if (process.env.NODE_ENV === 'production' || process.env.SEED_DEMO === 'false') return;

  const email = 'demo@example.com';
  const password = process.env.SEED_DEMO_PASSWORD ?? 'demo-password-change-me';
  const user = await prisma.user.upsert({
    where: { email },
    create: { email, name: 'Demo User', passwordHash: await argon2.hash(password, { type: argon2.argon2id }), emailVerifiedAt: new Date() },
    update: {},
  });
  const org = await prisma.organization.upsert({
    where: { slug: 'sample-org' },
    create: { name: 'Sample Org (development data)', slug: 'sample-org', subscription: { create: {} } },
    update: {},
  });
  await prisma.membership.upsert({
    where: { organizationId_userId: { organizationId: org.id, userId: user.id } },
    create: { organizationId: org.id, userId: user.id, role: 'OWNER' },
    update: {},
  });

  const project = await prisma.project.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: 'storefront' } },
    create: { organizationId: org.id, name: 'Storefront', slug: 'storefront', description: 'Sample project (development data)' },
    update: {},
  });
  const api = await prisma.project.upsert({
    where: { organizationId_slug: { organizationId: org.id, slug: 'payments-api' } },
    create: { organizationId: org.id, name: 'Payments API', slug: 'payments-api', description: 'Sample project (development data)' },
    update: {},
  });

  const services = [
    { projectId: project.id, name: 'GitHub API', category: 'API', endpoint: 'https://api.github.com/zen', providerSlug: 'github' },
    { projectId: project.id, name: 'npm Registry', category: 'API', endpoint: 'https://registry.npmjs.org/-/ping', providerSlug: 'npm' },
    { projectId: api.id, name: 'OpenAI API', category: 'AI', endpoint: 'https://api.openai.com/v1/models', providerSlug: 'openai', expectedStatusMax: 401 },
    { projectId: api.id, name: 'Cloudflare DNS', category: 'CLOUD', endpoint: 'https://cloudflare-dns.com/dns-query?name=example.com', providerSlug: 'cloudflare', expectedStatusMax: 415 },
  ] as const;
  for (const s of services) {
    const existing = await prisma.service.findFirst({ where: { organizationId: org.id, name: s.name } });
    if (existing) continue;
    await prisma.service.create({
      data: {
        organizationId: org.id,
        projectId: s.projectId,
        name: s.name,
        category: s.category,
        endpoint: s.endpoint,
        providerSlug: s.providerSlug,
        monitoringEnabled: true,
        intervalSeconds: 300,
        expectedStatusMax: 'expectedStatusMax' in s ? s.expectedStatusMax : 399,
      },
    });
  }

  // Real package versions (some with published advisories) registered manually.
  const deps = [
    { projectId: project.id, ecosystem: 'npm', name: 'lodash', version: '4.17.20' },
    { projectId: project.id, ecosystem: 'npm', name: 'express', version: '4.17.1' },
    { projectId: project.id, ecosystem: 'npm', name: 'request', version: '2.88.2' },
    { projectId: api.id, ecosystem: 'PyPI', name: 'django', version: '3.2.0' },
    { projectId: api.id, ecosystem: 'PyPI', name: 'requests', version: '2.25.0' },
    { projectId: api.id, ecosystem: 'npm', name: 'lodash', version: '4.17.20' },
  ] as const;
  for (const d of deps) {
    const pkg = await prisma.package.upsert({
      where: { ecosystem_name: { ecosystem: d.ecosystem, name: d.name } },
      create: { ecosystem: d.ecosystem, name: d.name },
      update: {},
    });
    const existing = await prisma.projectDependency.findFirst({ where: { projectId: d.projectId, packageId: pkg.id, source: 'MANUAL' } });
    if (!existing) {
      await prisma.projectDependency.create({
        data: { organizationId: org.id, projectId: d.projectId, packageId: pkg.id, version: d.version, source: 'MANUAL', direct: true },
      });
    }
  }
  console.log(`demo org "${org.name}" ready — sign in as ${email}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
