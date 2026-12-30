export function addDays(day: string, n: number): string;
export function review(card: any, got: boolean, today: string): { box: number; due_on: string; reviews: number; lapses: number };
export function dueCards<T>(cards: T[], today: string): T[];
export function makeQuiz(cards: any[], count?: number, random?: () => number): { card: any; question: string; answer: string; options: string[] }[];
export function planStudy(exams: { id: string; title: string; date: string; topics: string[] }[], today: string, blocksPerDay: number, minutes: number): { blocks: { exam_id: string; topic: string; day: string; minutes: number }[]; warnings: string[] };
export function dailyBriefing(data: Record<string, any[]>, now: Date, offset: number): string;
