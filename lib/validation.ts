import { z } from 'zod';
import { isValidTimeZone } from './time';

export const uuid = z.string().uuid();

const PASSWORD = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .max(72, 'Password must be at most 72 characters.')
  .regex(/[A-Za-z]/, 'Password must contain a letter.')
  .regex(/[0-9]/, 'Password must contain a number.');

const EMAIL = z.string().trim().toLowerCase().email().max(254);
const NAME = z.string().trim().min(2).max(100);

export const signupSchema = z.object({ fullName: NAME, email: EMAIL, password: PASSWORD }).strict();
// Do not apply password-strength rules on login (would leak the policy and break legacy passwords).
export const loginSchema = z.object({ email: EMAIL, password: z.string().min(1).max(200) }).strict();

export const timeZoneSchema = z.string().max(64).refine(isValidTimeZone, 'Unknown IANA time zone.');
export const levelSchema = z.coerce.number().int().min(100).max(600).refine((n) => n % 100 === 0, 'Level must be 100, 200, ... 600.');

export const completeOnboardingSchema = z
  .object({
    schoolId: uuid,
    departmentId: uuid,
    level: levelSchema,
    courseIds: z.array(uuid).min(1).max(15),
    timezone: timeZoneSchema.optional(),
  })
  .strict();

const q = z.string().trim().max(100).optional();
export const departmentsQuery = z.object({ schoolId: uuid, q });
export const schoolsQuery = z.object({ q });
export const coursesQuery = z.object({ departmentId: uuid, level: levelSchema.optional(), q });

export const idParam = (name: string) => z.object({ [name]: uuid } as Record<string, typeof uuid>);

export const tutorSchema = z
  .object({
    question: z.string().trim().min(2).max(2000),
    courseId: uuid,
    topicId: uuid.optional(),
    // Prior turns are accepted only as plain text for continuity; they are passed to the model as quoted,
    // untrusted data - never as assistant/system messages.
    history: z
      .array(z.object({ role: z.enum(['student', 'tutor']), text: z.string().trim().min(1).max(1500) }).strict())
      .max(6)
      .optional(),
  })
  .strict();

export const createGroupSchema = z
  .object({
    name: z.string().trim().min(3).max(80),
    description: z.string().trim().max(500).optional(),
    courseId: uuid,
    maxMembers: z.coerce.number().int().min(2).max(200).default(50),
  })
  .strict();

export const groupsQuery = z.object({
  scope: z.enum(['mine', 'discover']).default('mine'),
  courseId: uuid.optional(),
});

export const messagesQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: uuid.optional(), // message id cursor: return messages older than this one
});

export const sendMessageSchema = z.object({ content: z.string().trim().min(1).max(2000) }).strict();
