import { Prisma, PrismaClient } from "@prisma/client";

const globalForPrisma = globalThis as unknown as { prisma: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

// Background transcription jobs update a Recording well after it was created; the
// row may have been deleted in the meantime (e.g. the user deleted it mid-processing).
// Treat that as a no-op instead of an unhandled rejection.
export async function updateRecordingIfExists(id: string, data: Prisma.RecordingUpdateInput) {
  try {
    await prisma.recording.update({ where: { id }, data });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") return;
    throw err;
  }
}
