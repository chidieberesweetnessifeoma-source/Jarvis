export type Item = { source: string; text: string; topic?: string; caseName?: string };
export type Star = { id: string; type: 'case' | 'statute' | 'topic'; label: string; sources: string[]; percent: number | null; x: number; y: number };
export function universe(items: Item[], weak?: Record<string, number | null>, limit?: number): { nodes: Star[]; links: [string, string][]; total: number };
