import type { Role } from '@prisma/client';

/** İzin → bu izne sahip roller. Yeni bir izin eklemek için yalnızca burayı güncelleyin. */
export const PERMISSIONS = {
  'org:read': ['OWNER', 'ADMIN', 'EDITOR', 'ANALYST'],
  'org:update': ['OWNER', 'ADMIN'],
  'members:read': ['OWNER', 'ADMIN', 'EDITOR', 'ANALYST'],
  'members:manage': ['OWNER', 'ADMIN'],
  'billing:read': ['OWNER', 'ADMIN'],
  'billing:manage': ['OWNER'],
  'stores:read': ['OWNER', 'ADMIN', 'EDITOR', 'ANALYST'],
  'stores:manage': ['OWNER', 'ADMIN'],
  /** Mağazaya yazma erişimini açmak yalnızca firma sahibine aittir. */
  'stores:approve-write': ['OWNER'],
  'sync:run': ['OWNER', 'ADMIN', 'EDITOR'],
  'products:read': ['OWNER', 'ADMIN', 'EDITOR', 'ANALYST'],
  'products:edit': ['OWNER', 'ADMIN', 'EDITOR'],
  'matching:decide': ['OWNER', 'ADMIN', 'EDITOR'],
  'experiences:edit': ['OWNER', 'ADMIN', 'EDITOR'],
  'experiences:publish': ['OWNER', 'ADMIN'],
  'analytics:read': ['OWNER', 'ADMIN', 'EDITOR', 'ANALYST'],
  'audit:read': ['OWNER', 'ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, perm: Permission): boolean {
  return (PERMISSIONS[perm] as readonly Role[]).includes(role);
}

/** Rol hiyerarşisi: bir kullanıcı kendinden yüksek rol atayamaz. */
export const ROLE_RANK: Record<Role, number> = { OWNER: 4, ADMIN: 3, EDITOR: 2, ANALYST: 1 };
