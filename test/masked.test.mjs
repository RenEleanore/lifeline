import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../demo/index.html', import.meta.url), 'utf8');
const adapter = html.slice(html.indexOf('  function maskEmail('), html.indexOf('  function guideGet('));
const exportProfile = runInNewContext(`${adapter}\ninternalDSToProfile`, { clone: structuredClone, inferBaseKind: b => b.kind });

test('masked 导出掩码账号标签、登录名及档案备注中的邮箱和长数字', () => {
  const data = {
    accs: [{ id: 'a', fam: 'x', platform: 'X', tag: 'alice@example.net 1234567',
      loginName: 'alice@example.net', note: '联系 alice@example.net 或 +1 (555) 123-4567，编号 123456' }],
    bases: [{ id: 'b', name: '办公设备', kind: 'device', note: 'backup@example.net' }],
    _profileMeta: { owner: { note: '参考 1234567890' } },
    localTools: [{ id: 't', name: '本地工具', note: 'backup@example.net' }],
  };
  const masked = exportProfile(data, 'masked');
  assert.equal(masked.accounts[0].label, 'X al***@example.net ****4567');
  assert.equal(masked.accounts[0].login, 'al***@example.net');
  assert.equal(masked.accounts[0].note, '联系 al***@example.net 或 ****4567，编号 123456');
  assert.equal(masked.assets[0].note, 'ba***@example.net');
  assert.equal(masked.owner.note, '参考 ****7890');
  assert.equal(masked.localTools[0].note, 'ba***@example.net');
  assert.equal(exportProfile(data, 'full').accounts[0].note, data.accs[0].note);
  assert.equal(exportProfile(data, 'structure').accounts[0].note, '');
});
