import type { Advisory } from '@di/db';
import type { AdvisoryDto } from '@di/shared-types';

export const advisoryDto = (a: Advisory): AdvisoryDto => ({
  id: a.id,
  sourceId: a.sourceId,
  source: a.source,
  aliases: a.aliases,
  summary: a.summary,
  details: a.details,
  severity: a.severity,
  cvssScore: a.cvssScore,
  cvssVector: a.cvssVector,
  malicious: a.malicious,
  publishedAt: a.publishedAt?.toISOString() ?? null,
  modifiedAt: a.modifiedAt?.toISOString() ?? null,
  withdrawnAt: a.withdrawnAt?.toISOString() ?? null,
  references: (a.references as { type: string; url: string }[]) ?? [],
  ingestedAt: a.ingestedAt.toISOString(),
});
