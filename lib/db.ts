import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({ log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'] });

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;

/** Serialises work per key for the duration of the surrounding transaction (released on commit/rollback). */
export async function advisoryXactLock(tx: Pick<PrismaClient, '$executeRaw'>, key: string): Promise<void> {
  // Parameterised: the key is bound, never string-interpolated into SQL.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
}
