export type Board = { title: string; links: { from: string; to: string; label: string }[]; rows: { id: string; label: string }[][] };
export function cleanBoard(args: unknown): Board | null;
