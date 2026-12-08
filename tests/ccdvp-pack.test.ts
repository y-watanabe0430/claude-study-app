// CCDV-P のオリジナル問題パック (dist-private/CCDV-P.pack.json) をアプリ本体のコードで検証する。
// パックが無い環境(CI・他の人のクローン)ではスキップする。
import 'fake-indexeddb/auto';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { StudyDb } from '../src/core/db';
import { grade, isSubmittable } from '../src/core/grading';
import { createSession } from '../src/core/session';
import type { Question } from '../src/core/types';
import { validatePack } from '../src/core/validate';

const FILE = 'dist-private/CCDV-P.pack.json';

describe.skipIf(!existsSync(FILE))('CCDV-P オリジナル問題パック', () => {
  const load = () => validatePack(JSON.parse(readFileSync(FILE, 'utf8')));

  it('検証に通り、70問が公式ガイドの配点に沿って分かれている', () => {
    const v = load();
    expect(v.errors).toEqual([]);
    const qs = v.pack!.questions;
    expect(qs).toHaveLength(70);
    expect(new Set(qs.map((q) => q.ja.stem)).size).toBe(70);
    const byDomain = [...qs.reduce((m, q) => m.set(q.domainJa, (m.get(q.domainJa) ?? 0) + 1), new Map<string, number>()).values()];
    expect(byDomain).toEqual([12, 14, 8, 7, 8, 6, 8, 7]);
  });

  it('全問に各選択肢の解説があり、正解の回答で正解になる', () => {
    for (const q of load().pack!.questions) {
      expect(q.choices!.every((c) => !!c.explanationJa), q.id).toBe(true);
      expect(new Set(q.choices!.map((c) => c.textJa)).size, q.id).toBe(q.choices!.length);
      const r = { choiceIds: q.correctAnswer.choiceIds };
      expect(grade(q as Question, r), q.id).toBe(true);
      expect(isSubmittable(q as Question, r), q.id).toBe(true);
    }
  });

  it('取り込んで CCDV-P の70問模擬を作れる', async () => {
    const db = await StudyDb.open('ccdvp');
    const pack = load().pack!;
    expect((await db.importPack(pack)).added).toHaveLength(70);
    expect((await db.importPack(pack)).unchanged).toHaveLength(70);
    const s = createSession(await db.latestQuestions(), { exam: 'CCDV-P', mode: 'mock', shuffleChoices: true, shuffleQuestions: true, limitMinutes: 120, count: 70 });
    expect(s.questionRefs).toHaveLength(70);
  });
});
