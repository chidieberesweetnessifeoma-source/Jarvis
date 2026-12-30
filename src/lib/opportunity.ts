import type { Field } from '../components/Editor';

/** 9am, three days before the deadline; sooner deadlines get no reminder in the past. */
export function reminderAt(deadline: string | null | undefined, status: string, now = new Date()): string | null {
  if (!deadline || !['Saved', 'Applying'].includes(status)) return null;
  const at = new Date(`${deadline}T09:00:00`);
  at.setDate(at.getDate() - 3);
  if (at > now) return at.toISOString();
  // Less than three days left: remind in an hour, unless the deadline day has ended.
  return new Date(`${deadline}T23:59:59`) > now ? new Date(now.getTime() + 3_600_000).toISOString() : null;
}

export const CV_FIELDS: Field[] = [
  { name: 'name', label: 'Full name', required: true }, { name: 'contact', label: 'Email, phone, city' },
  { name: 'profile', label: 'Short profile', type: 'area' }, { name: 'education', label: 'Education', type: 'area' }, { name: 'experience', label: 'Experience and internships', type: 'area' },
  { name: 'moots', label: 'Moots, competitions and awards', type: 'area' }, { name: 'activities', label: 'Leadership and activities', type: 'area' }, { name: 'skills', label: 'Skills', type: 'area' },
];
export const cvText = (v: Record<string, string>) => [`# ${v.name ?? ''}`, v.contact ?? '', ...CV_FIELDS.slice(2).filter((f) => v[f.name]).flatMap((f) => ['', `# ${f.label}`, v[f.name]])].join('\n');
