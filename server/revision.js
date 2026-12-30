// Chat and voice tools for revision, the daily briefing and starting a study session.
import { dailyBriefing, dueCards } from '../shared/study.js';
import { runSpotify } from './spotify.js';

const S = { type: 'STRING' };
const obj = (properties, required = []) => ({ type: 'OBJECT', properties, required });
export const REVISION_TOOLS = [
  { name: 'add_flashcards', description: 'Save flashcards to a deck.', parameters: obj({ deck: S, cards: { type: 'ARRAY', items: obj({ front: S, back: S }, ['front', 'back']) } }, ['deck', 'cards']) },
  { name: 'add_case_brief', description: 'Save a case brief using only details the user gave. Leave unknown fields out.', parameters: obj({ name: S, citation: S, court: S, year: S, topic: S, facts: S, issue: S, holding: S, reasoning: S }, ['name']) },
  { name: 'get_revision', description: 'Read flashcards due for review (to quiz the user), deck names, saved case briefs and today\'s study plan.', parameters: obj({ search: { type: 'STRING', description: 'Words to find in case briefs or decks.' } }) },
  { name: 'get_briefing', description: 'The user\'s briefing for today: classes, deadlines, exams, tasks, reminders, study plan and flashcards due.' },
  { name: 'start_studying', description: 'Start a focus timer and the study playlist.', parameters: obj({ minutes: { type: 'INTEGER', description: 'Default 25.' }, goal: S, playlist: { type: 'STRING', description: 'Only if the user names one.' } }) },
];

const must = (r) => {
  if (!r.error) return r.data;
  throw new Error(/schema cache|does not exist/i.test(r.error.message) ? 'Study tools are not set up yet. The user needs to run 0004_study.sql in Supabase.' : r.error.message);
};
const text = (v, max) => String(v ?? '').trim().slice(0, max);

export async function runRevision(sb, name, args, ctx) {
  const today = new Date(Date.now() + ctx.offset * 60000).toISOString().slice(0, 10);
  if (name === 'add_flashcards') {
    const deck = text(args.deck, 80);
    const cards = (Array.isArray(args.cards) ? args.cards : []).slice(0, 30)
      .map((c) => ({ deck, front: text(c?.front, 1000), back: text(c?.back, 2000), due_on: today })).filter((c) => c.front && c.back);
    if (!deck || !cards.length) return { error: 'A deck name and at least one card with a front and a back are required.' };
    must(await sb.from('flashcards').insert(cards));
    ctx.actions.push(`${cards.length} flashcard${cards.length === 1 ? '' : 's'} saved to ${deck}`);
    return { saved: true };
  }
  if (name === 'add_case_brief') {
    const row = Object.fromEntries(['citation', 'court', 'year', 'topic', 'facts', 'issue', 'holding', 'reasoning'].map((k) => [k, text(args[k], ['facts', 'issue', 'holding', 'reasoning'].includes(k) ? 20000 : 200)]));
    row.name = text(args.name, 200);
    if (!row.name) return { error: 'A case name is required.' };
    must(await sb.from('case_briefs').insert(row));
    ctx.actions.push(`Case brief saved: ${row.name}`);
    return { saved: true };
  }
  if (name === 'get_revision') {
    const q = text(args.search, 100).toLowerCase();
    const cards = must(await sb.from('flashcards').select('deck,front,back,box,due_on').order('due_on').limit(1000));
    const cases = must(await sb.from('case_briefs').select('name,citation,court,year,topic,facts,issue,holding,reasoning').order('created_at', { ascending: false }).limit(200));
    const exams = must(await sb.from('examinations').select('id,starts_at').limit(500));
    const over = new Set(exams.filter((x) => x.starts_at && new Date(+new Date(x.starts_at) + ctx.offset * 60000).toISOString().slice(0, 10) < today).map((x) => x.id));
    const blocks = must(await sb.from('study_blocks').select('exam_id,topic,day,minutes,done').eq('done', false).lte('day', today).limit(50)).filter((b) => !over.has(b.exam_id));
    const has = (r) => !q || Object.values(r).join(' ').toLowerCase().includes(q);
    const found = cases.filter(has);
    return { decks: [...new Set(cards.map((c) => c.deck))], due_cards: dueCards(cards.filter(has), today).slice(0, 15).map(({ deck, front, back }) => ({ deck, front, back })),
      case_names: found.map((c) => c.name).slice(0, 50), cases: q ? found.slice(0, 4) : [], study_today: blocks };
  }
  if (name === 'get_briefing') {
    const read = async (t, cols) => must(await sb.from(t).select(cols).limit(500));
    const optional = async (t, cols) => (await sb.from(t).select(cols).limit(1000)).data ?? [];
    const [classes, assignments, exams, tasks, reminders, events, cards, blocks] = await Promise.all([
      read('timetable_events', 'title,weekday,start_time'), read('assignments', 'title,due_at,completed_at'), read('examinations', 'id,title,starts_at'),
      read('tasks', 'title,due_at,completed_at'), read('reminders', 'title,remind_at,done'), read('calendar_events', 'title,starts_at'),
      optional('flashcards', 'due_on'), optional('study_blocks', 'exam_id,topic,day,done')]);
    return { briefing: dailyBriefing({ classes, assignments, exams, tasks, reminders, events, cards, blocks }, new Date(), ctx.offset) };
  }
  const minutes = Math.min(240, Math.max(1, Math.round(Number(args.minutes)) || 25));
  const playlist = text(args.playlist, 100) || text((await sb.from('preferences').select('settings').maybeSingle()).data?.settings?.studyPlaylist, 100);
  ctx.client = { ...ctx.client, study: { minutes, goal: text(args.goal, 200) } };
  ctx.actions.push(`Study timer: ${minutes} minutes`);
  let music = 'No study playlist is set.';
  if (playlist) {
    const played = await runSpotify(ctx.spotify, 'spotify_play', { query: playlist, type: 'my_playlist' }, ctx);
    music = played.error ?? played.result;
  }
  return { done: true, timer: `${minutes} minutes, starting on this device unless a timer is already running`, music };
}
