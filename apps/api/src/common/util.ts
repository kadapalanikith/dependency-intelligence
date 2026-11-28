import { randomBytes } from 'node:crypto';

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';

export const shortSuffix = () => randomBytes(3).toString('hex');

export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);

export function paginate(page: number, pageSize: number) {
  return { skip: (page - 1) * pageSize, take: pageSize };
}
