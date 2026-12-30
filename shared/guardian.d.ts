export function risks(data: Record<string, any>, now?: Date): { level: 'high' | 'medium'; text: string }[];
export function catchUp(data: Record<string, any>, now?: Date, perDay?: number): { table: 'tasks' | 'study_blocks'; id: string; title: string; from: string; to: string }[];
