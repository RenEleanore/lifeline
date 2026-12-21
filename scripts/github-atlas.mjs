import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';

const repo = 'RenEleanore/lifeline';
const endpoint = 'repos/' + repo + '/issues';
const title = 'Atlas · 公共资料审核清单';
const gh = (...args) => execFileSync('gh', ['api', ...args], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
const input = gh(endpoint + '?state=open&per_page=100', '--paginate', '--jq',
  '.[] | select(.pull_request == null and ((.title | startswith("[Atlas] ")) or .title == "Atlas · 公共资料审核清单")) | {number,title,body,author:.user.login} | @json');
const report = JSON.parse(execFileSync(process.execPath, ['scripts/atlas.mjs', 'inbox'], { input, encoding: 'utf8' }));
if (process.env.ATLAS_DECISION) process.exit(0);
const dashboard = input.trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
  .find(i => i.title === title && i.author === 'github-actions[bot]');
const { review, held, merged, rejected, sources } = report;
const lines = [
  '每天合并开放中的提案。请勿在此粘贴档案或凭据。',
  `优先复核 ${review.length} · 暂存 ${held.length} · 已归并 ${merged} · 格式不符 ${rejected} · 独立来源 ${sources}`,
  '[人工复核后生成更新分支](https://github.com/' + repo + '/actions/workflows/atlas.yml) · [维护说明](https://github.com/RenEleanore/lifeline/blob/main/docs/14-Atlas与Agent协作.md)'
];
for (const r of [...review, ...held]) {
  lines.push('### ' + r.status + ' · ' + r.question,
    '来源 [登记原文](' + r.source + ') · ' + r.observedOn + ' · ' + r.issues.slice(0, 5).map(n => '#' + n).join(' '),
    '历史线索 ' + r.historical, '提案 ' + r.scope.join(' · ') + ' / ' + r.exception.join(' · '),
    '编号 `' + r.key + '@' + r.observedOn + '`');
}
const body = lines.join('\n\n');
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, body + '\n');
console.log(lines[1]);
if (!process.env.GITHUB_ACTIONS || process.env.GITHUB_REPOSITORY !== repo) process.exit(0);
if (dashboard) {
  if (dashboard.body !== body) gh(endpoint + '/' + dashboard.number, '-X', 'PATCH', '-f', 'body=' + body);
} else if (review.length || held.length) gh(endpoint, '-X', 'POST', '-f', 'title=' + title, '-f', 'body=' + body);
