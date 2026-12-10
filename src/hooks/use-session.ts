import { officePresentationActor } from '@/lib/rules/school-office';
import { useChairpersonStudent } from '@/context/chairperson-student';
import { useAuth } from "@/stores/auth";
import { useDb } from "@/stores/db";
import { usePlatform } from "@/stores/platform";
import { managerToUser } from "@/lib/rules/schools";
import { can, type Permission } from "@/lib/permissions";
import type { User } from "@/types/models";
import { useDepartmentWorkspace } from '@/context/department-workspace';
import { hasTeachingResponsibility, teacherPermissionAllowed } from '@/lib/rules/teacher-registration';
import { useTeachingWorkspace } from '@/context/teaching-workspace';

export function useCurrentUser(): User | undefined {
  const studentView = useChairpersonStudent();
  const workspace = useDepartmentWorkspace();
  const teaching = useTeachingWorkspace();
  const userId = useAuth((s) => s.userId);
  const dbUser = useDb((s) => s.users.find((u) => u.id === userId));
  const officeState = useDb();
  const sessionSlug = useAuth(s => s.tenantSlug);
  const effective = officeState.tenantId && officeState.tenantSlug && sessionSlug === officeState.tenantSlug
    ? officePresentationActor(dbUser, officeState, { id: officeState.tenantId, slug: officeState.tenantSlug }) : dbUser;
  const mgr = usePlatform((s) => s.managers.find((m) => m.id === userId));
  return studentView?.actor ?? teaching?.actor ?? workspace?.actor ?? effective ?? (mgr ? managerToUser(mgr) : undefined);
}

export function useCan(perm: Permission): boolean {
  const user = useCurrentUser();
  const teachers = useDb(s => s.teachers);
  const tenantId = useDb(s => s.tenantId);
  const slug = useAuth(s => s.tenantSlug);
  if (perm === 'education.view' && user?.role === 'student') return hasTeachingResponsibility(user, teachers, tenantId, slug);
  return teacherPermissionAllowed(user, perm);
}
