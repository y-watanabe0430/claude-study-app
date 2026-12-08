// CCDV-P のオリジナル練習問題 (translations/ccdv-p/*.json) から問題パックを作る。
// 出力: dist-private/CCDV-P.pack.json (Git管理外)
// 原稿の形式: {domain, items:[{q, ok:[[選択肢, 理由]], ng:[[選択肢, 理由]], e, src}]}
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const DIR = 'translations/ccdv-p';
// 公式試験ガイド v1.0 (2026-11) の分野と、70問に換算した問題数
const DOMAINS = {
  1: ['高度なエージェント設計とオーケストレーション', 17, 12],
  2: ['本番の統合・信頼性・知識グラウンディング', 20, 14],
  3: ['可観測性と本番監視', 12, 8],
  4: ['高度なデバッグと障害対応', 10, 7],
  5: ['評価エンジニアリングと品質保証', 12, 8],
  6: ['大規模なコストとレイテンシの最適化', 8, 6],
  7: ['ランタイムのガードレールと本番セキュリティ', 11, 8],
  8: ['ソフトウェア開発を担うエージェント群の運用', 10, 7],
};
const DOC = {
  ratelimit: 'https://platform.claude.com/docs/en/api/rate-limits',
  caching: 'https://platform.claude.com/docs/en/build-with-claude/prompt-caching',
  refusal: 'https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback',
  stop: 'https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback',
  fast: 'https://platform.claude.com/docs/en/build-with-claude/fast-mode',
  hooks: 'https://code.claude.com/docs/en/hooks',
  settings: 'https://code.claude.com/docs/en/settings',
  headless: 'https://code.claude.com/docs/en/headless',
  otel: 'https://code.claude.com/docs/en/monitoring-usage',
};
const basis = (src) =>
  src === 'guide' ? '設計判断の問題。公式試験ガイドの出題範囲に基づく作成者(AI)の判断で、特定の公式ページが正解を述べているわけではない。'
  : src === 'ref' ? 'Claude API の公式リファレンス(2026-11-03時点)の記述に基づく。'
  : '右の出典ページ(2026-12-09時点)の仕様に基づく。';

// 原稿は正解を先に書くので、並び順は問題ごとに決定的にシャッフルする
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const shuffle = (arr, r) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const sets = readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${DIR}/${f}`, 'utf8')));
sets.sort((a, b) => a.domain - b.domain);
const errors = [];
const questions = [];
const positions = {};
let longestCorrectSingle = 0, singles = 0, n = 0;
// 単一選択の正解位置は a〜d が均等になるように割り当てる
const slots = shuffle(Array.from({ length: 80 }, (_, i) => i % 4), rng(42));
let slotNo = 0;

for (const d of Object.keys(DOMAINS).map(Number)) {
  const items = sets.filter((s) => s.domain === d).flatMap((s) => s.items);
  const [name, , want] = DOMAINS[d];
  if (items.length !== want) errors.push(`分野${d}: ${items.length}問 (想定 ${want}問)`);
  for (const it of items) {
    n++;
    const num = String(n).padStart(2, '0');
    const multi = it.ok.length === 2;
    if (![1, 2].includes(it.ok.length) || it.ng.length < 3) errors.push(`${num}: 選択肢の数が不正`);
    if (multi !== it.q.includes('2つ選んで')) errors.push(`${num}: 選択数の指定と正解数が合わない`);
    if (it.src !== 'guide' && it.src !== 'ref' && !DOC[it.src]) errors.push(`${num}: 不明な出典キー ${it.src}`);
    const all = [...it.ok.map((x) => ({ text: x[0], why: x[1], correct: true })), ...it.ng.map((x) => ({ text: x[0], why: x[1], correct: false }))];
    const mixed = shuffle(all, rng(1000 + n * 7919));
    if (!multi) {
      const at = slots[slotNo++];
      const cur = mixed.findIndex((c) => c.correct);
      [mixed[at], mixed[cur]] = [mixed[cur], mixed[at]];
    }
    const choices = mixed.map((c, i) => ({ id: 'abcde'[i], textJa: c.text, explanationJa: c.why }));
    const correctIds = mixed.map((c, i) => (c.correct ? 'abcde'[i] : null)).filter(Boolean);
    if (!multi) {
      singles++;
      positions[correctIds[0]] = (positions[correctIds[0]] ?? 0) + 1;
      const len = it.ok[0][0].length;
      if (it.ng.every((x) => x[0].length < len)) longestCorrectSingle++;
    }
    questions.push({
      id: `CCDV-P:claude-original:${num}`, revision: 1, exam: 'CCDV-P', type: multi ? 'multiple' : 'single',
      domainJa: name, status: 'ready', translationStatus: 'original_ja',
      ja: { stem: it.q, explanation: it.e },
      choices, requiredSelections: it.ok.length, correctAnswer: { choiceIds: correctIds },
      source: { sourceId: 'claude-original', originalId: num, ...(DOC[it.src] ? { url: DOC[it.src] } : {}) },
      supplemental: { sourceNote: `AIが作成したオリジナル問題(人による確認は未実施。本番の試験問題ではない)。${basis(it.src)}` },
    });
  }
}

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const pack = {
  schemaVersion: '1.0', packId: 'claude-ccdv-p-original-ja', version: '1.0.0',
  titleJa: 'CCDV-P 開発者・上級 オリジナル練習問題(AI作成・非公式)', language: 'ja', createdAt: new Date().toISOString(), questions,
};
mkdirSync('dist-private', { recursive: true });
writeFileSync('dist-private/CCDV-P.pack.json', JSON.stringify(pack, null, 1));
const bySrc = questions.reduce((m, q) => { const k = q.source.url ? '公式ページ' : q.supplemental.sourceNote.includes('リファレンス') ? 'APIリファレンス' : '設計判断'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
console.log(`${questions.length}問 (単一 ${singles} / 複数 ${questions.length - singles})`);
console.log('根拠の内訳', JSON.stringify(bySrc));
console.log('単一選択の正解位置', JSON.stringify(positions));
console.log(`単一選択で正解が最長の選択肢: ${longestCorrectSingle}/${singles} (${Math.round((longestCorrectSingle / singles) * 100)}%)`);
