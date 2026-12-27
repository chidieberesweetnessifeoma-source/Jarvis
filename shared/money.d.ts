export const CATEGORIES: string[];
export const INCOME_CATEGORIES: string[];
export function total(rows: any[]): number;
export function inMonth(rows: any[], month: string): any[];
export function monthReport(transactions: any[], budgets: any[], month: string): { income: number; expenses: number; net: number; categories: { category: string; spent: number; budget: number | null }[] };
