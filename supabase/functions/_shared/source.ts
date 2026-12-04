// Where a flashcard came from. The model cites short refs; we turn them into
// asset ids the app can open: "P2@04:30" = recording part 2 at 4m30s,
// "S1#3" = attachment S1 page 3, "S1" = attachment S1.

export type CardSource = { asset_id: string; at_sec: number | null; page: number | null };

export function resolveSource(
  ref: string | null | undefined,
  parts: string[], // audio asset ids, index 0 = P1
  attachments: string[], // slide/photo asset ids, index 0 = S1
): CardSource | null {
  if (!ref) return null;
  const r = ref.trim().toUpperCase();

  const p = /^P(\d+)(?:\s*@\s*(\d{1,3}):(\d{2})(?::(\d{2}))?)?$/.exec(r);
  if (p) {
    const id = parts[Number(p[1]) - 1];
    if (!id) return null;
    let at: number | null = null;
    if (p[2] != null) {
      at = p[4] != null
        ? Number(p[2]) * 3600 + Number(p[3]) * 60 + Number(p[4])
        : Number(p[2]) * 60 + Number(p[3]);
    }
    return { asset_id: id, at_sec: at, page: null };
  }

  const s = /^S(\d+)(?:\s*#\s*(\d+))?$/.exec(r);
  if (s) {
    const id = attachments[Number(s[1]) - 1];
    if (!id) return null;
    return { asset_id: id, at_sec: null, page: s[2] != null ? Number(s[2]) : null };
  }
  return null;
}
