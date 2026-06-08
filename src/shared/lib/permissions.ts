import type { PermissionKind } from '../../types/domain';

export function permissionScope(kind: PermissionKind, detail: string): string {
  return `${kind}:${detail}`;
}
