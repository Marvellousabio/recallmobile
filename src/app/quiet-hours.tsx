import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { Button, Card, Chip, Field, Screen, T } from '@/components/ui';
import { Space, useColors } from '@/constants/theme';
import { formatTime } from '@/db/repo';
import { validBlock, type QuietBlock } from '@/lib/quiet';
import { loadQuietBlocks, saveQuietBlocks } from '@/lib/reminders';

const ORDER = [1, 2, 3, 4, 5, 6, 0];
const HOURS = Array.from({ length: 24 }, (_, i) => i * 60);
const PRESETS = ['work', 'fellowship', 'sleep'] as const;

function HourPicker({ label, value, onChange }: { label: string; value: number; onChange: (m: number) => void }) {
  return (
    <View style={{ gap: Space.sm }}>
      <T v="small">{label}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs }}>
        {HOURS.map((m) => (
          <Chip key={m} label={formatTime(m)} selected={m === value} onPress={() => onChange(m)} />
        ))}
      </View>
    </View>
  );
}

export default function QuietHours() {
  const { t } = useTranslation();
  const c = useColors();
  const short = t('daysShort', { returnObjects: true }) as string[];
  const [blocks, setBlocks] = useState<QuietBlock[]>([]);
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState('');
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5]);
  const [start, setStart] = useState(9 * 60);
  const [end, setEnd] = useState(17 * 60);

  useEffect(() => {
    loadQuietBlocks().then(setBlocks);
  }, []);

  const persist = async (next: QuietBlock[]) => {
    setBlocks(next);
    await saveQuietBlocks(next);
  };

  const pickPreset = (p: (typeof PRESETS)[number]) => {
    setLabel(t(`quiet.${p}`));
    if (p === 'work') { setDays([1, 2, 3, 4, 5]); setStart(9 * 60); setEnd(17 * 60); }
    if (p === 'fellowship') { setDays([0]); setStart(8 * 60); setEnd(13 * 60); }
    if (p === 'sleep') { setDays([0, 1, 2, 3, 4, 5, 6]); setStart(22 * 60); setEnd(6 * 60); }
  };

  const add = async () => {
    await persist([...blocks, { id: randomUUID(), label: label.trim() || t('quiet.busy'), days, start_min: start, end_min: end }]);
    setAdding(false);
    setLabel('');
  };

  const daysLabel = (d: number[]) =>
    d.length === 7 ? t('quiet.everyDay') : ORDER.filter((x) => d.includes(x)).map((x) => short[x]).join(', ');

  const valid = validBlock({ days, start_min: start, end_min: end });

  return (
    <Screen>
      <T v="title">{t('quiet.title')}</T>
      <T v="muted">{t('quiet.hint')}</T>

      {blocks.map((b) => (
        <Card key={b.id} style={{ gap: Space.xs }}>
          <T v="body" style={{ fontWeight: '600' }}>{b.label}</T>
          <T v="small">{daysLabel(b.days)} · {formatTime(b.start_min)}–{formatTime(b.end_min)}</T>
          <Button kind="ghost" label={t('quiet.remove')} onPress={() => persist(blocks.filter((x) => x.id !== b.id))} />
        </Card>
      ))}
      {blocks.length === 0 && !adding && <T v="small">{t('quiet.none')}</T>}

      {!adding ? (
        <Button label={t('quiet.add')} onPress={() => setAdding(true)} />
      ) : (
        <Card style={{ gap: Space.md }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.sm }}>
            {PRESETS.map((p) => (
              <Chip key={p} label={t(`quiet.${p}`)} selected={label === t(`quiet.${p}`)} onPress={() => pickPreset(p)} />
            ))}
          </View>
          <Field label={t('quiet.name')} placeholder={t('quiet.namePh')} value={label} onChangeText={setLabel} />
          <T v="small">{t('quiet.days')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: Space.xs }}>
            {ORDER.map((d) => (
              <Chip
                key={d}
                label={short[d]}
                selected={days.includes(d)}
                onPress={() => setDays(days.includes(d) ? days.filter((x) => x !== d) : [...days, d])}
              />
            ))}
          </View>
          <HourPicker label={t('quiet.from')} value={start} onChange={setStart} />
          <HourPicker label={t('quiet.to')} value={end} onChange={setEnd} />
          {end < start && <T v="small">{t('quiet.overnight')}</T>}
          {!valid && <T v="small" style={{ color: c.danger }}>{t('quiet.invalid')}</T>}
          <Button label={t('common.save')} onPress={add} disabled={!valid} />
          <Button kind="ghost" label={t('common.cancel')} onPress={() => setAdding(false)} />
        </Card>
      )}
    </Screen>
  );
}
