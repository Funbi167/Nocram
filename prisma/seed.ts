/**
 * SAMPLE reference data so the onboarding flow can be exercised locally/staging.
 * - Upsert-only: never deletes or overwrites student data, progress, lessons or enrollments.
 * - Refuses to run when NODE_ENV=production unless SEED_ALLOW_PRODUCTION=true.
 * - Course codes/titles/topics are illustrative placeholders, NOT any university's official syllabus.
 *   Replace with real, approved curriculum data before launch.
 */
import { PrismaClient } from '@prisma/client';

if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
  console.error('Refusing to seed in production. Set SEED_ALLOW_PRODUCTION=true to override.');
  process.exit(1);
}

const prisma = new PrismaClient();

const data = [
  {
    name: 'University of Ibadan', shortName: 'UI', state: 'Oyo',
    departments: [
      {
        name: 'Computer Science',
        courses: [
          { code: 'CSC 101', title: 'Introduction to Computer Science', level: 100, semester: 1, topics: ['History and Generations of Computers', 'Number Systems and Conversions', 'Algorithms and Flowcharts', 'Introduction to Programming'] },
          { code: 'CSC 201', title: 'Data Structures', level: 200, semester: 1, topics: ['Arrays and Linked Lists', 'Stacks and Queues', 'Trees', 'Sorting Algorithms'] },
        ],
      },
      {
        name: 'Economics',
        courses: [{ code: 'ECO 101', title: 'Principles of Economics I', level: 100, semester: 1, topics: ['Scarcity and Choice', 'Demand and Supply', 'Elasticity', 'Consumer Behaviour'] }],
      },
    ],
  },
  {
    name: 'University of Lagos', shortName: 'UNILAG', state: 'Lagos',
    departments: [
      {
        name: 'Mechanical Engineering',
        courses: [{ code: 'MEG 201', title: 'Engineering Thermodynamics I', level: 200, semester: 1, topics: ['Basic Concepts and Definitions', 'Zeroth and First Laws', 'Properties of Pure Substances', 'Second Law and Entropy'] }],
      },
    ],
  },
];

async function main() {
  for (const s of data) {
    const school = await prisma.school.upsert({ where: { name: s.name }, update: {}, create: { name: s.name, shortName: s.shortName, state: s.state } });
    for (const d of s.departments) {
      const dept = await prisma.department.upsert({ where: { schoolId_name: { schoolId: school.id, name: d.name } }, update: {}, create: { schoolId: school.id, name: d.name } });
      for (const c of d.courses) {
        const course = await prisma.course.upsert({
          where: { departmentId_code: { departmentId: dept.id, code: c.code } },
          update: {},
          create: { departmentId: dept.id, code: c.code, title: c.title, level: c.level, semester: c.semester },
        });
        for (const [i, title] of c.topics.entries()) {
          await prisma.topic.upsert({
            where: { courseId_position: { courseId: course.id, position: i + 1 } },
            update: {},
            create: { courseId: course.id, title, position: i + 1 },
          });
        }
      }
    }
  }
  console.log('Seeded sample reference data (upsert-only).');
}

main().catch((e) => { console.error(e instanceof Error ? e.name : e); process.exit(1); }).finally(() => prisma.$disconnect());
