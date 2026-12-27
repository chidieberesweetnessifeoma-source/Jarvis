export type Band = { letter: string; min: number; points: number };
export type Gpa = { value: number; units: number } | null;
export const DEFAULT_SCALE: Band[];
export function gradeReport(courses: any[], grades: any[], scale?: Band[]): {
  rows: { course: any; got: number; of: number; percent: number | null; units: number; band?: Band }[];
  semesters: { name: string; gpa: Gpa }[]; cgpa: Gpa;
};
