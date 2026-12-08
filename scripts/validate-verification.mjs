// 他のツールが作った検証結果(translations/verification/output/)の網羅性と形式を検査する。
//   A = 翻訳の忠実さの点検 (Matthew版の全236問が対象)
//   B = 問題・正解そのものの正しさの検証 (全472問が対象)
// 使い方: node scripts/validate-verification.mjs [A|B|all]
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const IN = 'translations/verification/input';
const OUT = 'translations/verification/output';
const which = process.argv[2] ?? 'all';
const index = JSON.parse(readFileSync(`${IN}/index.json`, 'utf8'));
const errors = [];
const warnings = [];
const OFFICIAL = /^https:\/\/(platform\.claude\.com|docs\.claude\.com|docs\.anthropic\.com|www\.anthropic\.com|anthropic\.com|support\.claude\.com|support\.anthropic\.com|modelcontextprotocol\.io|github\.com\/anthropics|github\.com\/modelcontextprotocol|code\.claude\.com)\//;
const isStr = (v) => typeof v === 'string' && v.trim().length > 0;

function load(task, chunk) {
  const p = `${OUT}/${task}/${chunk}.json`;
  if (!existsSync(p)) return null;
  try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { errors.push(`${task}/${chunk}: JSONとして読めない (${e.message})`); return undefined; }
}

function checkA(chunk, data, ids) {
  const seen = new Set();
  for (const r of data.results ?? []) {
    seen.add(r.id);
    if (!ids.includes(r.id)) errors.push(`A/${chunk}: 想定外のID ${r.id}`);
    if (!['ok', 'minor', 'major'].includes(r.verdict)) errors.push(`A/${chunk} ${r.id}: verdict が不正 (${r.verdict})`);
    const issues = r.issues ?? [];
    if (r.verdict === 'ok' && issues.length) errors.push(`A/${chunk} ${r.id}: ok なのに issues がある`);
    if (r.verdict !== 'ok' && !issues.length) errors.push(`A/${chunk} ${r.id}: ${r.verdict} なのに issues が空`);
    const worst = issues.some((i) => i.severity === 'major') ? 'major' : issues.length ? 'minor' : 'ok';
    if (r.verdict !== worst) errors.push(`A/${chunk} ${r.id}: verdict(${r.verdict}) が issues の最悪の重大度(${worst})と一致しない`);
    for (const i of issues) {
      for (const k of ['field', 'severity', 'en', 'ja', 'problem', 'suggestedJa']) if (!isStr(i[k])) errors.push(`A/${chunk} ${r.id}: issue の ${k} が空`);
      if (!['minor', 'major'].includes(i.severity)) errors.push(`A/${chunk} ${r.id}: severity が不正 (${i.severity})`);
    }
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`A/${chunk}: ${id} の結果がない`);
}

function checkB(chunk, data, ids) {
  const seen = new Set();
  const VERD = ['confirmed', 'disputed', 'ambiguous', 'unverifiable', 'outdated'];
  for (const r of data.results ?? []) {
    seen.add(r.id);
    if (!ids.includes(r.id)) errors.push(`B/${chunk}: 想定外のID ${r.id}`);
    if (!VERD.includes(r.verdict)) errors.push(`B/${chunk} ${r.id}: verdict が不正 (${r.verdict})`);
    if (!['high', 'medium', 'low'].includes(r.confidence)) errors.push(`B/${chunk} ${r.id}: confidence が不正`);
    if (!isStr(r.summary)) errors.push(`B/${chunk} ${r.id}: summary が空`);
    const claims = r.claims ?? [];
    if (!claims.length) errors.push(`B/${chunk} ${r.id}: claims が空 (検証した主張を列挙する)`);
    const urls = claims.flatMap((c) => c.sources ?? []);
    for (const c of claims) {
      if (!isStr(c.claim)) errors.push(`B/${chunk} ${r.id}: claim が空`);
      if (!['supported', 'contradicted', 'unverifiable'].includes(c.status)) errors.push(`B/${chunk} ${r.id}: claim.status が不正 (${c.status})`);
      if (c.status !== 'unverifiable' && !(c.sources ?? []).length) errors.push(`B/${chunk} ${r.id}: 「${String(c.claim).slice(0, 30)}…」は ${c.status} だが出典URLがない`);
    }
    for (const u of urls) {
      if (!/^https:\/\//.test(u)) errors.push(`B/${chunk} ${r.id}: 出典がURLでない (${u})`);
      else if (!OFFICIAL.test(u)) warnings.push(`B/${chunk} ${r.id}: 公式ドメイン以外の出典 ${u}`);
    }
    if (['confirmed', 'disputed', 'outdated'].includes(r.verdict) && !urls.length) errors.push(`B/${chunk} ${r.id}: ${r.verdict} だが出典URLが1つもない`);
    if (r.verdict === 'confirmed' && claims.some((c) => c.status === 'contradicted')) errors.push(`B/${chunk} ${r.id}: confirmed なのに contradicted の主張がある`);
    if (r.verdict === 'confirmed' && r.confidence === 'low') warnings.push(`B/${chunk} ${r.id}: confirmed だが confidence が low`);
    if (r.verdict === 'disputed' && !(Array.isArray(r.suggestedAnswer) && r.suggestedAnswer.length) && !isStr(r.suggestedAnswerNote)) errors.push(`B/${chunk} ${r.id}: disputed だが suggestedAnswer / suggestedAnswerNote がない`);
    if (typeof r.keyedAnswerCorrect !== 'boolean' && r.keyedAnswerCorrect !== null) errors.push(`B/${chunk} ${r.id}: keyedAnswerCorrect は true/false/null`);
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`B/${chunk}: ${id} の結果がない`);
}

const report = {};
for (const task of ['A', 'B']) {
  if (which !== 'all' && which !== task) continue;
  const targets = index.chunks.filter((c) => task === 'B' || c.source === 'matthew');
  const total = targets.reduce((n, c) => n + c.count, 0);
  let done = 0, doneChunks = 0;
  const counts = {};
  for (const c of targets) {
    const data = load(task, c.chunk);
    if (!data) continue;
    doneChunks++;
    (task === 'A' ? checkA : checkB)(c.chunk, data, c.ids);
    for (const r of data.results ?? []) { if (c.ids.includes(r.id)) { done++; counts[r.verdict] = (counts[r.verdict] ?? 0) + 1; } }
  }
  report[task] = { chunks: `${doneChunks}/${targets.length}`, questions: `${done}/${total}`, verdicts: counts };
}
console.log(JSON.stringify(report, null, 1));
console.log(`\nエラー ${errors.length}件 / 警告 ${warnings.length}件`);
for (const e of errors.slice(0, 40)) console.log('  ERROR', e);
for (const w of warnings.slice(0, 15)) console.log('  WARN ', w);
if (errors.length > 40) console.log(`  …ほか ${errors.length - 40} 件`);
process.exit(errors.length ? 1 : 0);
