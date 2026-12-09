import type { Prisma } from '@prisma/client';
import { prisma } from './prisma.js';

export async function audit(entry: {
  organizationId?: string | null;
  userId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  meta?: Prisma.InputJsonValue;
  ip?: string;
}) {
  await prisma.auditLog.create({ data: { ...entry } });
}

export async function notify(organizationId: string, level: 'INFO' | 'SUCCESS' | 'WARNING' | 'ERROR', title: string, body: string, link?: string) {
  await prisma.notification.create({ data: { organizationId, level, title, body, link } });
}
