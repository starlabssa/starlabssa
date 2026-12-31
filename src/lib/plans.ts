/** Prices and limits. Change them here; checkout, pricing page, and limits all follow. */
export const FREE_DAILY_QUESTIONS = 5;
/** Fair-use ceiling for pass holders, so one shared account cannot run up the AI bill. */
export const PRO_DAILY_QUESTIONS = 200;

export const PLANS = {
  month: { name: 'Monthly pass', days: 30, amount: 25, note: 'Good for exam season.' },
  semester: { name: 'Semester pass', days: 120, amount: 79, note: 'One payment for the whole term.' },
} as const;

export const CURRENCY = 'SAR';
export type PlanId = keyof typeof PLANS;

/** Courses in the course hub. */
export const FREE_COURSES = 1;
export const PRO_COURSES = 10;
