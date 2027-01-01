export type Road = { xp: [string, number][]; total: number; level: number; floor: number; next: number; skills: { topic: string; percent: number | null; level: string }[]; bosses: { id: string; title: string; days: number; ready: number; matched: boolean }[] };
export function road(data: Record<string, any[]>, now?: number): Road;
