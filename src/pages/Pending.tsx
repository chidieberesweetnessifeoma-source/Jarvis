import type { SectionId } from '../lib/logic';

const INFO: Partial<Record<SectionId, [number, string, string]>> = {
  academic: [5, 'Courses, timetable, assignments, exams, Study Mode and GPA.', 'Nothing extra.'],
  finance: [6, 'Income, expenses, budgets and charts.', 'No bank connection needed.'],
  goals: [6, 'Goals, habits and streaks.', 'Nothing extra.'],
  automation: [7, 'Apple Shortcuts workflows with a run history.', 'Shortcuts you approve on your iPad.'],
  files: [5, 'Upload, organise and summarise documents.', 'Supabase Storage; summaries need the AI brain.'],
  media: [7, 'Playlists and media links.', 'Spotify needs its own sign-in and may need a paid plan.'],
};

export default function Pending({ id }: { id: SectionId }) {
  const [phase, what, needs] = INFO[id]!;
  return (
    <section className="card">
      <span className="tag">Not built yet · planned for Phase {phase}</span>
      <p>{what}</p>
      <p className="muted">What it needs: {needs}</p>
      <a className="button" href="#/command">Back to Command Centre</a>
    </section>
  );
}
