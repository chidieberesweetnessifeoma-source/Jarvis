import type { SectionId } from '../lib/logic';

const INFO: Partial<Record<SectionId, [number, string, string]>> = {
  chat: [2, 'Text conversations with JARVIS, history and tool actions.', 'An OpenAI API key with billing (paid, separate from ChatGPT).'],
  voice: [3, 'Two-way spoken conversation with interruption and live transcript.', 'Phase 2 first. Voice usage costs more per minute than text.'],
  daily: [4, 'Daily agenda, routines and evening review.', 'Nothing extra.'],
  academic: [5, 'Courses, timetable, assignments, exams, Study Mode and GPA.', 'Nothing extra.'],
  calendar: [4, 'Day, week and month views with events and reminders.', 'Apple Calendar links come in Phase 7.'],
  notes: [4, 'Notes, folders, tags and search.', 'Nothing extra.'],
  finance: [6, 'Income, expenses, budgets and charts.', 'No bank connection needed.'],
  goals: [6, 'Goals, habits and streaks.', 'Nothing extra.'],
  automation: [7, 'Apple Shortcuts workflows with a run history.', 'Shortcuts you approve on your iPad.'],
  files: [5, 'Upload, organise and summarise documents.', 'Supabase Storage; summaries need the AI brain.'],
  media: [7, 'Playlists and media links.', 'Spotify needs its own sign-in and may need a paid plan.'],
  memory: [2, 'Things you choose to have JARVIS remember, which you can edit or delete.', 'Nothing extra.'],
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
