import { z } from 'zod';
import { exists, join, root, json } from './io.ts';

const short = z.string().trim().min(1).max(16);
const schema = z
  .object({
    brand: short.default('SESTID X'),
    color: z
      .string()
      .regex(/^#[0-9a-f]{6}$/i)
      .default('#FF974F'),
    host: short.default('Sestid'),
    pronunciation: short.optional(),
    motto: z.string().trim().min(1).max(24).default('与你一起探索未知，发现未来，'),
    goodbye: short.default('我们下期见。'),
  })
  .strict();
export function parseProfile(data: unknown) {
  const obj = schema.parse(data);
  return {
    ...obj,
    pronunciation: obj.pronunciation ?? (obj.host === 'Sestid' ? '赛斯蒂' : obj.host),
  };
}
const path = join(root, '.local/profile.json');
export const profile = parseProfile(exists(path) ? json(path) : {});
