// Default: ABUAD Students' Handbook (2021 copy), section 2.25. Editable in the Grades tab.
export const DEFAULT_SCALE = [{ letter: 'A', min: 70, points: 5 }, { letter: 'B', min: 60, points: 4 }, { letter: 'C', min: 50, points: 3 }, { letter: 'D', min: 45, points: 2 }, { letter: 'F', min: 0, points: 0 }];

/** A course counts toward GPA only once its recorded assessments add up to at least 100 marks and it has units. */
export function gradeReport(courses, grades, scale = DEFAULT_SCALE) {
  const bands = [...scale].sort((a, b) => b.min - a.min);
  const rows = courses.map((c) => {
    const mine = grades.filter((g) => g.course_id === c.id);
    const got = mine.reduce((s, g) => s + Number(g.score), 0), of = mine.reduce((s, g) => s + Number(g.max_score), 0);
    const percent = of ? (got / of) * 100 : null;
    const units = Number(c.credit_units) || 0;
    const band = of >= 100 && units ? bands.find((b) => Math.round(percent) >= b.min) : undefined;
    return { course: c, got, of, percent, units, band };
  });
  const gpa = (list) => {
    const done = list.filter((r) => r.band);
    const units = done.reduce((s, r) => s + r.units, 0);
    return units ? { value: done.reduce((s, r) => s + r.band.points * r.units, 0) / units, units } : null;
  };
  const semesters = [...new Set(rows.map((r) => r.course.semester || 'No semester'))].sort()
    .map((name) => ({ name, gpa: gpa(rows.filter((r) => (r.course.semester || 'No semester') === name)) }));
  return { rows, semesters, cgpa: gpa(rows) };
}
