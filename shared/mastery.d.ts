export type Mastery = { topic: string; percent: number | null; evidence: number; last: number; level: string };
export function mastery(data: { cards?: any[]; exams?: any[]; logs?: any[] }, now?: number): Mastery[];
export function readiness(list: Mastery[]): number | null;
