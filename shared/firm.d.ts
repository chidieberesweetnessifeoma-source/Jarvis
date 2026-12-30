export type Step = { type: string; title: string; days: number; due?: string; answer?: string; score?: number; feedback?: string; development?: string };
export const STEPS: { type: string; title: string; days: number }[];
export const RANKS: { name: string; closed: number; average: number }[];
export function dueDate(days: number, now?: Date): string;
export function finalScore(score: number, due: string | undefined, now?: Date): number;
export function matterPercent(steps: Step[]): number;
export function standing(matters: Record<string, any>[]): { closed: number; average: number; rank: string; next: { name: string; closed: number; average: number } | null };
