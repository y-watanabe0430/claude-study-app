// 他のツール(例: Antigravity)に検証を依頼するための入力データを作る。
// 出力: translations/verification/input/ (Git管理外。元教材由来の本文を含むので公開しない)
//   <資格>-<出典>-<NN>.json : 1ファイル10問。各問に英語原文(Matthew版のみ)・日本語訳・採点上の正解・補足を入れる
//   index.json              : チャンク一覧(件数・優先度)
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

const OUT = 'translations/verification/input';
const pack = JSON.parse(readFileSync('dist-private/ALL.pack.json', 'utf8'));
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const CODE = /[A-Za-z][A-Za-z0-9_.]*[A-Za-z0-9_]|\d[\d,.]*/g;
const claimDensity = (s) => [...String(s).matchAll(CODE)].filter((m) => /_|[a-z][A-Z]|\d/.test(m[0])).length;

function record(q) {
  const matthew = q.source.sourceId === 'matthew';
  const o = q.originalText ?? {};
  const correctIds = q.correctAnswer.choiceIds ?? [];
  const r = {
    id: q.id,
    exam: q.exam,
    source: q.source.sourceId,
    type: q.type,
    domainJa: q.domainJa,
    revision: q.revision,
    requiredSelections: q.requiredSelections ?? null,
    // 採点上の正解 (これが正しいかを検証する)
    keyedAnswer: q.type === 'matching' ? { matches: q.correctAnswer.matches } : q.type === 'ordering' ? { order: q.correctAnswer.order } : { choiceIds: correctIds },
    ja: {
      scenario: q.ja.scenario ?? null,
      background: q.ja.background ?? null,
      stem: q.ja.stem,
      choices: (q.choices ?? []).map((c) => ({ id: c.id, text: c.textJa, ...(c.explanationJa ? { explanation: c.explanationJa } : {}) })),
      matching: q.matching ?? null,
      explanation: q.ja.explanation,
      supplemental: q.supplemental ?? null,
    },
    reviewNotes: q.reviewNotes ?? [],
  };
  if (matthew) {
    // 翻訳元の英語。choices の順序は ja.choices と同じ(id = 選択肢の記号の小文字)
    r.en = {
      scenario: o.scenario ?? null,
      background: o.background ?? null,
      stem: o.stem,
      choices: (o.choices ?? []).map((t, i) => ({ id: (q.choices?.[i]?.id) ?? null, text: t })),
      explanation: o.explanation,
      wrongExplanation: o.wrongExplanation ?? null,
    };
  }
  const evidence = [r.ja.stem, ...r.ja.choices.map((c) => c.text), r.ja.explanation].join(' ');
  r.claimDensity = claimDensity(evidence) + claimDensity(JSON.stringify(r.en ?? {}));
  return r;
}

const groups = new Map();
for (const q of pack.questions) {
  const k = `${q.exam}-${q.source.sourceId}`;
  if (!groups.has(k)) groups.set(k, []);
  groups.get(k).push(record(q));
}
const index = [];
for (const [k, list] of groups) {
  for (let i = 0; i < list.length; i += 10) {
    const chunk = list.slice(i, i + 10);
    const name = `${k}-${String(i / 10 + 1).padStart(2, '0')}`;
    writeFileSync(`${OUT}/${name}.json`, JSON.stringify({ chunk: name, questions: chunk }, null, 1));
    index.push({ chunk: name, exam: chunk[0].exam, source: chunk[0].source, count: chunk.length, ids: chunk.map((c) => c.id), claimDensity: chunk.reduce((n, c) => n + c.claimDensity, 0) });
  }
}
writeFileSync(`${OUT}/index.json`, JSON.stringify({ createdAt: new Date().toISOString(), totalQuestions: pack.questions.length, chunks: index }, null, 1));
const m = index.filter((c) => c.source === 'matthew');
console.log(`チャンク ${index.length} (うち翻訳点検の対象=Matthew版 ${m.length}チャンク/${m.reduce((n, c) => n + c.count, 0)}問)、全 ${pack.questions.length} 問`);
