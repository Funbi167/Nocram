import { requireUser } from '@/lib/auth';
import { ok, readJson, route } from '@/lib/http';
import { completeOnboarding, getOnboardingStatus } from '@/lib/services/onboarding';
import { completeOnboardingSchema } from '@/lib/validation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Onboarding completion status for the signed-in student. */
export const GET = route(async (req) => ok(await getOnboardingStatus(await requireUser(req))));

/** Saves school/department/level and replaces the student's course enrollments. The user comes from the session only. */
export const POST = route(async (req) => {
  const user = await requireUser(req);
  const input = await readJson(req, completeOnboardingSchema);
  return ok(await completeOnboarding(user, input));
});
