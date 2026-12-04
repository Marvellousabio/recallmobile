import { getDb, newId, now } from './index';

/** One explanation of ~2 minutes of a live lecture. */
export type LiveNote = {
  id: string;
  lecture_id: string;
  at: string;
  transcript: string;
  explanation: string;
  terms: { term: string; meaning: string }[];
};

/** A test, exam or assignment the lecturer announced. */
export type Announcement = {
  id: string;
  lecture_id: string;
  course_id: string;
  code: string;
  kind: 'test' | 'exam' | 'assignment';
  due_date: string | null;
  detail: string;
  status: 'new' | 'added' | 'dismissed';
};

export type RawAnnouncement = { kind: string; when: string | null; detail: string };

export async function addLiveNote(lectureId: string, n: Omit<LiveNote, 'id' | 'lecture_id' | 'at'>) {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO live_notes (id, lecture_id, at, transcript, explanation, terms) VALUES (?, ?, ?, ?, ?, ?)',
    newId(), lectureId, now(), n.transcript, n.explanation, JSON.stringify(n.terms ?? []),
  );
}

export async function listLiveNotes(lectureId: string): Promise<LiveNote[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<any>('SELECT * FROM live_notes WHERE lecture_id = ? ORDER BY at', lectureId);
  return rows.map((r) => ({ ...r, terms: JSON.parse(r.terms) }));
}

const KINDS = new Set(['test', 'exam', 'assignment']);
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** Saves announcements; the same text for the same lecture is only stored once. */
export async function addAnnouncements(lectureId: string, list: RawAnnouncement[]) {
  if (!list?.length) return;
  const db = await getDb();
  const l = await db.getFirstAsync<{ course_id: string }>('SELECT course_id FROM lectures WHERE id = ?', lectureId);
  if (!l) return;
  for (const a of list) {
    if (!KINDS.has(a.kind) || !a.detail?.trim()) continue;
    await db.runAsync(
      `INSERT OR IGNORE INTO announcements (id, lecture_id, course_id, kind, due_date, detail, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'new', ?)`,
      newId(), lectureId, l.course_id, a.kind, isDate(a.when) ? a.when : null, a.detail.trim(), now(),
    );
  }
}

export async function listAnnouncements(opts: { lectureId?: string; status?: Announcement['status'] } = {}): Promise<Announcement[]> {
  const db = await getDb();
  const where = ['co.deleted = 0'];
  const args: string[] = [];
  if (opts.lectureId) { where.push('a.lecture_id = ?'); args.push(opts.lectureId); }
  if (opts.status) { where.push('a.status = ?'); args.push(opts.status); }
  return db.getAllAsync<Announcement>(
    `SELECT a.*, co.code FROM announcements a JOIN courses co ON co.id = a.course_id
     WHERE ${where.join(' AND ')} ORDER BY a.created_at DESC`,
    ...args,
  );
}

export async function setAnnouncementStatus(id: string, status: Announcement['status']) {
  const db = await getDb();
  await db.runAsync('UPDATE announcements SET status = ? WHERE id = ?', status, id);
}
