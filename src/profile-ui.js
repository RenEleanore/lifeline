/* ==================== v29_profile_io: lifeline-profile/0.1 双向适配器 · 拖拽导入 · PWA ==================== */
  function guideGet() { try { return JSON.parse(localStorage.getItem('lf27.guide') || '{}'); } catch (e) { return {}; } }
  function guideMark(k) { try { const g = guideGet(); g[k] = 1; localStorage.setItem('lf27.guide', JSON.stringify(g)); } catch (e) { /* ignore */ } }
  function openAssistant(context = {}) {
    if (rejectSnapshotEdit()) return;
    if (DATA !== 'copy' && DATA !== 'mine') {
      useData('mine');
      context = { assist: context.assist };
    }
    openBackupDialog('assistant', context);
  }

  function prepareAssistant(dlg, paste, context) {
    const profile = internalDSToProfile(CUR, 'full');
    const shape = JSON.stringify([profile.accounts.map(a => a.id), profile.assets.map(a => a.id), profile.links.map(linkKey)]);
    const previous = lget('assistant', {});
    const prefix = previous.shape === shape ? previous.prefix : 'ref' + Date.now().toString(36) + '_';
    const task = assistantTask(profile, prefix);
    const focus = task.names.get(context?.ref);
    const instruction = {
      audit:'核对登录和找回方式，先问最重要的一个问题。',
      loss:'梳理失效后的恢复顺序，分别说明已知条件和还需要确认的条件。',
      move:'列出换绑顺序和不能直接停用的理由。逐项问我是否真的完成。',
      bill:'帮我核对订阅来源、扣款渠道和取消入口，金额和日期由我自行补充，不猜测。',
      link:'核对账号绑定，区分登录、找回和扣款，先问我哪一项需要调整。'
    }[context?.assist];
    if (instruction) task.prompt += `\n本次重点${focus ? '（' + focus + '）' : ''}：${instruction}只在我确认变更后生成更新。`;
    const count = task.names.size;
    const section = paste.closest('.field-blk');
    for (const block of dlg.querySelectorAll('.sh-body > .field-blk')) if (block !== section) block.style.display = 'none';
    section.querySelector('.field-hdr').textContent = '把助手的回复粘到这里';
    section.querySelector('#bkImportInp').parentElement.style.display = 'none';
    section.querySelector('.why').textContent = '自动预览，确认前不会改图。';
    section.querySelector('#bkPasteGo').style.display = 'none';
    const intro = document.createElement('div');
    intro.className = 'field-blk';
    intro.innerHTML = `<div class="field-hdr">${count ? '让助手帮你更新关系图' : '跟助手聊几句，画出第一张图'}</div>
      <p class="why">${instruction || '复制到常用助手，再说一句「我的旧手机号用来找回工作邮箱」。无需插件、真实号码或密码。'}</p>
      <button type="button" class="btn blue" id="assistantCopy">${count ? '复制任务和现有关系' : '复制建图任务'}</button>
      <p class="why">${count ? '含平台、入口类型和连线，用代号替代账号名称。' : '只复制整理说明。'}不会自动发送。</p>
      <details><summary>查看要复制的内容</summary><textarea readonly rows="5" aria-label="发给助手的内容" style="width:100%"></textarea></details>
      <div class="why" role="status"></div>`;
    section.before(intro);
    const text = intro.querySelector('textarea');
    text.value = task.prompt;
    const status = intro.querySelector('[role=status]');
    const remember = () => {
      lset('assistant', { prefix, shape, assist: context?.assist, ref: context?.ref });
      renderProfileStatus();
    };
    text.oncopy = remember;
    intro.querySelector('button').onclick = async () => {
      try {
        await navigator.clipboard.writeText(task.prompt);
        remember();
        status.textContent = '已复制。发给助手后，把整段回复粘贴到下方。';
      } catch {
        intro.querySelector('details').open = true;
        text.select();
        status.textContent = '浏览器没有允许复制，请复制选中的文字。';
      }
    };
    return task;
  }

  async function copyText(text, message) {
    try { await navigator.clipboard.writeText(text); showToast(message); }
    catch { showToast('复制失败，请检查浏览器剪贴板权限'); }
  }

  function rejectSnapshotEdit() {
    if (DATA !== 'snapshot') return false;
    showToast('这是只读快照。请选择「另存为可编辑副本」或切回我的档案。');
    return true;
  }

  function renderProfileStatus() {
    const bar = document.getElementById('profileStatus');
    if (!bar) return;
    const count = ['mine', 'copy'].includes(DATA) ? lget('unbacked', 0) : 0;
    const pending = ['mine', 'copy'].includes(DATA) && lget('assistant', null);
    bar.hidden = DATA !== 'snapshot' && !count && !pending;
    if (DATA === 'mine' && window.__LIFELINE_LOCAL_SYNC__ && localStorage.getItem('lf27.syncConflict')) {
      bar.hidden = false;
      bar.innerHTML = '<span role="alert">文件同步已暂停。请先导出浏览器中的修改。</span><button class="btn sm" id="keepBrowser">备份</button><button class="btn sm" id="useDisk">重新读取磁盘</button>';
      bar.querySelector('#keepBrowser').onclick = () => openBackupDialog();
      bar.querySelector('#useDisk').onclick = () => {
        if (!confirm('重新读取会用磁盘档案替换当前浏览器里的修改。已另存备份并继续？')) return;
        localStorage.removeItem('lf27.syncConflict');
        location.reload();
      };
    } else if (DATA === 'snapshot') {
      bar.innerHTML = `<span role="status">当前为${CUR._profileMeta?.privacy === 'structure' ? '纯拓扑' : CUR._profileMeta?.privacy === 'full' ? '备份' : '脱敏'}／只读快照</span>
        <button type="button" class="btn sm" id="snapshotCopy">另存为可编辑副本</button>
        <button type="button" class="btn sm" id="snapshotBack">${hasMineAny() ? '切回我的档案' : '切回示例'}</button>`;
      if (CUR._profileMeta?.privacy === 'full' && !window.__LIFELINE_LOCAL_SYNC__) {
        const backup = CUR;
        const current = localStorage.getItem('lf27.data.mine');
        bar.insertAdjacentHTML('beforeend', `<details><summary id="restoreMine">恢复到我的档案</summary>
          <p>将恢复 ${backup.accs.length} 个账号和 ${backup.bases.length} 项资源。${current ? '会替换当前档案，恢复后可以撤销。' : '将创建我的档案。'}</p>
          <button type="button" class="btn sm blue" id="confirmRestore">确认恢复</button></details>`);
        bar.querySelector('#confirmRestore').onclick = () => {
          if (current !== localStorage.getItem('lf27.data.mine')) return showToast('原档案已经改变，请重新打开备份核对。');
          readSlot('mine');
          if (!commit('恢复完整备份', () => { CUR = backup; }, {quiet:true,resetSelection:true})) {
            DATA = 'snapshot'; CUR = backup; loadedRevision = null;
            return;
          }
          localStorage.removeItem(lsk('assistant'));
          switchMainTab('graph');
          showToast('已恢复到我的档案','撤销',undoLast);
        };
      }
      bar.querySelector('#snapshotCopy').onclick = () => {
        if (localStorage.getItem('lf27.data.copy') && !confirm('覆盖上次另存的可编辑副本？')) return;
        applyImportedDS(CUR, '已另存为可编辑副本', { slot: 'copy', editable: true });
      };
      bar.querySelector('#snapshotBack').onclick = () => useData(hasMineAny() ? 'mine' : 'heavy');
    } else if (pending) {
      bar.innerHTML = '<button class="btn sm blue" id="resumeAssistant">粘贴助手回复</button><button class="btn sm ghost" id="cancelAssistant">结束本次整理</button>';
      bar.querySelector('#resumeAssistant').onclick = () => openAssistant(pending);
      bar.querySelector('#cancelAssistant').onclick = () => {
        localStorage.removeItem(lsk('assistant'));
        renderProfileStatus();
      };
    } else if (count) {
      bar.innerHTML = `<span role="status">有 ${count} 次本地变更尚未备份</span><button type="button" class="btn sm" id="backupReminder">导出备份</button>`;
      bar.querySelector('#backupReminder').onclick = () => openBackupDialog();
    }
  }

  function downloadJsonFile(obj, filename, backup = false) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' }));
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    if (backup) {
      if (DATA === 'mine') guideMark('mineExported');
      lset('unbacked', 0);
      renderProfileStatus();
    }
  }

  const _localSync = { enabled: false, signature: '', file: '', busy: false, pending: null, conflicted: false };

  function noteProfileEdit() {
    if (!['mine', 'copy'].includes(DATA)) return;
    try { lset('unbacked', lget('unbacked', 0) + 1); }
    catch { showToast('本地空间不足，请及时导出备份。'); }
    renderProfileStatus();
    pushLocalSync();
  }

  async function pushLocalSync() {
    if (!_localSync.enabled || _localSync.readOnly || _localSync.conflicted || localStorage.getItem('lf27.syncConflict') || DATA !== 'mine' || CUR._profileMeta?.privacy && CUR._profileMeta.privacy !== 'full') return;
    _localSync.pending = internalDSToProfile(CUR, 'full');
    if (_localSync.busy) return;
    _localSync.busy = true;
    try {
      while (_localSync.pending) {
        const payload = _localSync.pending;
        _localSync.pending = null;
        const response = await fetch('/api/profile', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'If-Match': _localSync.signature }, body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error(response.status === 409 ? '磁盘档案已被修改' : '写入本地文件失败');
        _localSync.signature = (await response.json()).signature;
      }
    } catch (error) {
      _localSync.conflicted = true;
      localStorage.setItem('lf27.syncConflict', '1');
      renderProfileStatus();
      showToast(`${error.message}。浏览器保留了你的修改，请先导出备份。`);
    } finally { _localSync.busy = false; }
  }

  async function encodeProfileBase64Url(obj) {
    let bytes = new TextEncoder().encode(JSON.stringify(obj));
    let key = 'p';
    try {
      const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
      bytes = new Uint8Array(await new Response(stream).arrayBuffer());
      key = 'pz';
    } catch { /* Older browsers can still create and read uncompressed #p links. */ }
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return `${key}=${btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  }

  async function decodeProfileBase64Url(str, compressed) {
    const binary = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
    let bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
    if (compressed) {
      const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
      const chunks = [];
      let length = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((length += value.length) > 5 * 1024 * 1024) { await reader.cancel(); throw new Error('直达档案过大'); }
        chunks.push(value);
      }
      bytes = new Uint8Array(await new Blob(chunks).arrayBuffer());
    }
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  const BACKUP_FORMAT = 'lifeline-encrypted/1';
  async function backupKey(passphrase, salt) {
    const input = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations: 600000, hash: 'SHA-256' },
      input, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
    );
  }

  function backupBase64(bytes) {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }

  async function sealBackup(profile, passphrase) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = new TextEncoder().encode(JSON.stringify(profile));
    const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await backupKey(passphrase, salt), data);
    return { format: BACKUP_FORMAT, salt: backupBase64(salt), iv: backupBase64(iv), data: backupBase64(new Uint8Array(encrypted)) };
  }

  async function unsealBackup(file, passphrase) {
    const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
    const salt = decode(file.salt), iv = decode(file.iv);
    if (file.format !== BACKUP_FORMAT || salt.length !== 16 || iv.length !== 12) throw new Error('备份格式不符');
    const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await backupKey(passphrase, salt), decode(file.data));
    const profile = JSON.parse(new TextDecoder().decode(bytes));
    if (!isLifelineProfile(profile)) throw new Error('档案校验失败');
    return profile;
  }

  function openProtectedBackup(file) {
    const dlg = document.getElementById('dlgBackup');
    if (!dlg.open) openBackupDialog();
    const body = dlg.querySelector('.sh-body');
    body.innerHTML = `<form id="restoreBackup" style="display:grid;gap:12px">
      <label for="unlockKey">输入备份口令，先打开只读副本</label>
      <input id="unlockKey" type="password" autocomplete="off" required>
      <button class="btn blue" type="submit">解锁并校验</button>
      <span role="status" class="why"></span></form>`;
    const form = body.querySelector('form');
    form.querySelector('input').focus();
    form.onsubmit = async event => {
      event.preventDefault();
      const status = form.querySelector('[role=status]');
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        const profile = await unsealBackup(file, form.querySelector('input').value);
        if (!dlg.open || !form.isConnected) return;
        const restored = profileToInternalDS(profile);
        form.reset();
        status.textContent = `已校验 · ${profile.accounts.length} 个账号，${profile.assets.length} 项资源，${profile.links.length} 条关系`;
        form.querySelector('input').remove();
        form.querySelector('label').remove();
        button.type = 'button';
        button.textContent = '打开只读副本';
        button.onclick = () => {
          dlg.close();
          applyImportedDS(restored, '已打开备份副本，原档案保留', { slot: 'snapshot' });
        };
      } catch {
        status.textContent = '解锁失败，请检查口令、文件完整性和浏览器加密支持。';
      } finally {
        button.disabled = false;
      }
    };
  }

  function applyImportedDS(ds, toastText, opts = {}) {
    const snapshot = opts.slot === 'snapshot' || (!opts.editable && ['masked', 'structure'].includes(ds._profileMeta?.privacy));
    const slot = snapshot ? 'snapshot' : opts.slot || 'mine';
    const encoded = snapshot ? null : JSON.stringify(ds);
    if (!snapshot) {
      const key = 'lf27.data.' + slot;
      try { localStorage.setItem(key, encoded); }
      catch { throw new Error('浏览器空间不足，未替换原档案。'); }
    }
    DATA = slot;
    loadedRevision = encoded;
    CUR = ds;
    if (!snapshot && !opts.quietSync) noteProfileEdit();
    buildGraph(CUR);
    resetGraphSelection();
    switchMainTab('graph');
    if (toastText) showToast(toastText);
  }

  function importLifelineJsonText(text, opts = {}) {
    const clean = extractJsonText(text);
    const raw = JSON.parse(clean || '{}');
    if (isLifelineProfile(raw)) {
      const ds = profileToInternalDS(raw);
      const aCnt = raw.accounts.length;
      const bCnt = raw.assets.length;
      const lCnt = raw.links.length;
      applyImportedDS(
        ds,
        opts.toast || `✓ 已导入标准档案：${aCnt} 个账号、${bCnt} 个底子、${lCnt} 条连线`,
        opts
      );
      return { kind: 'lifeline-profile/0.1', accounts: aCnt, assets: bCnt, links: lCnt };
    }
    if (Array.isArray(raw.bases) && Array.isArray(raw.accs)) {
      const parsed = migrateDS(raw);
      applyImportedDS(
        parsed,
        opts.toast || `✓ 已恢复档案：${parsed.accs.length} 个账号、${parsed.bases.length} 个底子`,
        opts
      );
      return { kind: 'v27', accounts: parsed.accs.length, assets: parsed.bases.length };
    }
    throw new Error('不支持的 JSON 格式');
  }

  function importFileText(text) {
    const raw = JSON.parse(extractJsonText(text));
    if (raw?.format === BACKUP_FORMAT) return openProtectedBackup(raw);
    importLifelineJsonText(text, hasMineAny() ? { slot: 'snapshot', toast: '已打开只读副本，你的原档案保留不变' } : {});
    document.getElementById('dlgBackup').close();
  }

  // Upgrade openBackupDialog with lifeline-profile/0.1 import/export, clipboard copy & paste-to-render
  openBackupDialog = function (mode, context) {
    const assistant = mode === 'assistant';
    const dlg = document.getElementById('dlgBackup');
    const hist = lget('hist', []);
    dlg.innerHTML = `<div class="sh-head"><div class="sh-title-row"><h2 id="dlgBkTitle">${assistant ? (DATA === 'copy' ? '助手 · 可编辑副本' : '助手 · 我的档案') : '备份与恢复'}</h2><button type="button" class="btn sm ghost" id="bkX" aria-label="关闭">✕</button></div></div>
      <div class="sh-body" style="display:grid;gap:12px">
        <div class="field-blk">
          <div class="field-hdr">保存当前档案 · ${DATA === 'mine' ? '我的档案' : DATA === 'copy' ? '可编辑副本' : DATA === 'snapshot' ? '只读副本' : '示例档案'}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn sm blue" id="bkEncrypt">加密备份</button>
            <button type="button" class="btn sm" id="bkChooseFile">从文件恢复</button>
            <button type="button" class="btn sm" id="bkCopyPrompt">找助手帮忙</button>
          </div>
          <details id="bkMore"><summary>更多导出和分享方式</summary>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
            <button type="button" class="btn sm" id="bkExpFull">明文档案</button>
            <button type="button" class="btn sm" id="bkExpMasked">脱敏档案</button>
            <button type="button" class="btn sm" id="bkExpStruct">仅关系结构</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
            <button type="button" class="btn sm" id="bkCopyMasked">复制脱敏档案</button>
            <button type="button" class="btn sm" id="bkCopyLink">复制脱敏链接</button>
          </div>
          <span class="why">明文含备注。脱敏后仍能看出平台和关系，分享前请检查。</span></details>
          <form id="sealForm" hidden>
            <div style="display:grid;gap:8px;margin-top:10px">
              <input type="password" id="sealKey" required minlength="12" autocomplete="new-password" aria-label="备份口令" placeholder="设置口令，至少 12 个字符">
              <input type="password" id="sealRepeat" required autocomplete="new-password" aria-label="确认口令" placeholder="再次输入口令">
              <button class="btn blue" type="submit">下载加密文件</button>
              <span role="status" class="why">请另存口令，丢失后无法找回。恢复时选择此 JSON 文件。</span>
            </div>
          </form>
          <span class="why">建议加密保存到另一台设备。浏览器里的数据仍为明文。</span>
        </div>
        <div class="field-blk">
          <div class="field-hdr">粘贴档案或助手回复</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <input type="file" id="bkImportInp" accept=".json,.lifeline.json" hidden>
            <button type="button" class="btn sm" id="bkLoadExample">查看只读示例（${window.LIFELINE_EXAMPLE_PROFILE.accounts.length} 个号）</button>
            ${['heavy','light'].includes(DATA) ? '<button type="button" class="btn sm" id="bkResetDemo">重置当前示例</button>' : ''}
          </div>
          <div style="display:grid;gap:6px;margin-top:8px">
            <textarea id="bkPasteInp" rows="3" placeholder="把复制的内容粘贴在这里，可包含助手的解释文字" style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--line,rgba(15,23,42,.15));background:rgba(120,120,128,.06);color:inherit;font:12.5px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical"></textarea>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="why" style="margin:0">也可把 .lifeline.json 文件直接拖进页面任意位置。</span>
              <button type="button" class="btn sm blue" id="bkPasteGo">检查内容</button>
            </div>
          </div>
          <div id="bkPatchPreview" aria-live="polite"></div>
        </div>
        <div class="field-blk"><div class="field-hdr"><span>最近的修改</span></div>
          ${hist.length ? hist.slice(0, 12).map((h, i) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px"><span><b>${esc(h.txt)}</b> <span class="mute">${esc(h.t)}</span></span><button type="button" class="btn sm" data-bkrev="${i}">恢复</button></div>`).join('') : '<span class="mute">暂无操作记录</span>'}
        </div>
        <div class="field-blk"><div class="field-hdr"><span>数据存在哪里？</span></div><span class="why">${localStorage.getItem('lf27.syncConflict') ? '浏览器保留了未同步的修改，请先导出备份。' : _localSync.enabled && !_localSync.readOnly && DATA === 'mine' ? `当前处于本地联动模式，所有修改将实时同步到本机文件（${esc(_localSync.file)}），绝不上传外部服务器。` : '纯前端本地运行，你的账号、卡尾号与关系图仅存在当前浏览器本地，绝不上传任何服务器。'}</span></div>
      </div>`;

    document.getElementById('bkX').onclick = () => dlg.close();
    document.getElementById('bkChooseFile').onclick = () => document.getElementById('bkImportInp').click();
    const fullExport = document.getElementById('bkExpFull');
    fullExport.disabled = DATA === 'snapshot';
    const seal = dlg.querySelector('#sealForm');
    const encrypt = dlg.querySelector('#bkEncrypt');
    encrypt.disabled = fullExport.disabled || !window.crypto?.subtle;
    dlg.onclose = () => dlg.querySelectorAll('input[type=password]').forEach(input => { input.value = ''; });
    encrypt.onclick = () => {
      seal.hidden = !seal.hidden;
      seal.reset();
      if (!seal.hidden) seal.querySelector('#sealKey').focus();
    };
    seal.onsubmit = async event => {
      event.preventDefault();
      const pass = seal.querySelector('#sealKey').value;
      const status = seal.querySelector('[role=status]');
      if (pass.length < 12 || pass !== seal.querySelector('#sealRepeat').value) {
        status.textContent = '口令至少 12 个字符，两次输入须一致。';
        return;
      }
      const submit = seal.querySelector('button');
      submit.disabled = true;
      encrypt.disabled = true;
      try {
        const revision = lget('unbacked', 0);
        const current = CUR;
        const profile = internalDSToProfile(CUR, DATA === 'copy' ? CUR._profileMeta?.privacy || 'full' : 'full');
        const file = await sealBackup(profile, pass);
        if (!dlg.open || !seal.isConnected) return;
        if (current !== CUR || revision !== lget('unbacked', 0)) throw new Error('档案已变更');
        downloadJsonFile(file, `lifeline-${today()}.encrypted.json`, true);
        seal.reset();
        status.textContent = '已请求下载。请在另一设备打开文件，确认能用口令解锁。';
      } catch {
        status.textContent = '未完成备份，请核对当前档案并重试。';
      } finally {
        submit.disabled = false;
        encrypt.disabled = false;
      }
    };
    fullExport.onclick = () => {
      const p = internalDSToProfile(CUR, DATA === 'copy' ? CUR._profileMeta?.privacy || 'full' : 'full');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.lifeline.json`, true);
      showToast('✓ 已导出当前档案的完整备份');
    };
    document.getElementById('bkCopyPrompt').onclick = () => { dlg.close(); openAssistant(); };
    document.getElementById('bkExpMasked').onclick = () => {
      const p = internalDSToProfile(CUR, 'masked');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.masked.lifeline.json`);
      showToast('已导出脱敏档案，分享前请检查');
    };
    document.getElementById('bkExpStruct').onclick = () => {
      const p = internalDSToProfile(CUR, 'structure');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.structure.lifeline.json`);
      showToast('已导出关系结构');
    };
    document.getElementById('bkCopyMasked').onclick = async () => {
      try {
        const text = JSON.stringify(internalDSToProfile(CUR, 'masked'), null, 2);
        await navigator.clipboard.writeText(text);
        showToast('✓ 已复制脱敏版 JSON，可直接贴给手机/网页 AI');
      } catch {
        showToast('复制失败，请检查浏览器剪贴板权限');
      }
    };
    document.getElementById('bkCopyLink').onclick = async () => {
      try {
        const masked = internalDSToProfile(CUR, 'masked');
        const encoded = await encodeProfileBase64Url(masked);
        if (encoded.length > 12000) {
          showToast('档案较长（>12KB），建议点「复制脱敏 JSON 给 AI」');
          return;
        }
        const base = location.protocol === 'file:' ? 'https://reneleanore.github.io/lifeline/demo/' : location.origin + location.pathname;
        const url = base + '#' + encoded;
        await navigator.clipboard.writeText(url);
        showToast('✓ 已复制脱敏直达链接（数据仅在 URL 本地解析）');
      } catch {
        showToast('复制链接失败，请检查浏览器剪贴板权限');
      }
    };
    const paste = document.getElementById('bkPasteInp');
    const preview = document.getElementById('bkPatchPreview');
    const task = assistant && prepareAssistant(dlg, paste, context);
    const stored = localStorage.getItem(lsk('data'));
    paste.oninput = () => {
      preview.replaceChildren();
      if (assistant && paste.value.trim()) {
        document.getElementById('bkPasteGo').click();
        preview.scrollIntoView({ block: 'nearest' });
      }
    };
    document.getElementById('bkPasteGo').onclick = () => {
      if (!paste.value.trim()) return showToast('请先粘贴档案或助手的完整回复');
      try {
        const raw = JSON.parse(extractJsonText(paste.value));
        if (raw?.format === BACKUP_FORMAT) return openProtectedBackup(raw);
        if (!assistant && (isLifelineProfile(raw) || Array.isArray(raw?.bases))) {
          importFileText(paste.value);
          return;
        }
        if (rejectSnapshotEdit()) return;
        const base = CUR;
        const current = internalDSToProfile(base, 'full');
        const signature = JSON.stringify({ ...current, updatedAt: null });
        const diff = assistant ? assistantChanges(raw, current, task) : previewProfilePatch(current, raw);
        const names = new Map([...current.assets, ...current.accounts, ...diff.profile.assets, ...diff.profile.accounts]
          .map(n => [n.id, n.label || n.platform || n.kind]));
        const relation = { loginVia: '登录', loginEmail: '邮箱登录', loginPhone: '手机登录', twofa: '二次验证', verifyPhone: '短信验证', device: '设备验证', recover: '找回', pays: '付款', network: '网络' };
        const symbols = { add: '+ 新增', update: '~ 修改', remove: '− 删除' };
        const summary = [['新增', diff.counts.add], ['修改', diff.counts.update], ['删除', diff.counts.remove]]
          .filter(([, count]) => count).map(([name, count]) => name + ' ' + count + ' 项').join('，');
        preview.innerHTML = `<p><b>变更预览</b> · ${summary || '没有改动'}</p>
          <ol class="patch-diff">${diff.changes.map(change => {
            const item = change.after || change.before;
            const label = item.label || item.id || `${names.get(item.from) || item.from} → ${names.get(item.to) || item.to}（${relation[item.rel] || item.rel}）`;
            const details = change.type === 'update'
              ? Object.entries({ ...change.before, ...change.after }).filter(([key]) => JSON.stringify(change.before[key]) !== JSON.stringify(change.after[key]))
                .map(([key]) => `${key}：${JSON.stringify(change.before[key]) ?? '空'} → ${JSON.stringify(change.after[key]) ?? '空'}`).join('；') : '';
            return `<li>${symbols[change.type]} ${esc(label)}${details ? `<br><span class="why">${esc(details)}</span>` : ''}</li>`;
          }).join('')}</ol>
          <button type="button" class="btn sm blue" id="bkApplyPatch" ${diff.changes.length ? '' : 'disabled'}>确认保存到图中</button>`;
        document.getElementById('bkApplyPatch').onclick = () => {
          const latest = internalDSToProfile(CUR, 'full');
          if (CUR !== base || localStorage.getItem(lsk('data')) !== stored || JSON.stringify({ ...latest, updatedAt: null }) !== signature) {
            preview.textContent = '档案已改变。请重新打开最新档案后再核对。';
            return;
          }
          diff.profile.privacy = CUR._profileMeta?.privacy || 'full';
          if (!commit(`合并补丁（${diff.changes.length} 项）`, () => { CUR = profileToInternalDS(diff.profile); }, {resetSelection:true})) return;
          dlg.close();
          if (assistant) {
            localStorage.removeItem(lsk('assistant'));
            switchMainTab('graph');
            renderProfileStatus();
          }
        };
      } catch (error) {
        preview.textContent = error instanceof SyntaxError || error instanceof TypeError
          ? '没有读到完整的关系图。请让助手按原任务返回完整代码块，再整段粘贴。'
          : error.message;
      }
    };
    document.getElementById('bkImportInp').onchange = (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          importFileText(String(r.result || '{}'));
        } catch {
          showToast('文件格式不对，请确认是 .lifeline.json 或备份 JSON');
        }
      };
      r.readAsText(f);
    };
    const exBtn = document.getElementById('bkLoadExample');
    if (exBtn) {
      exBtn.onclick = () => {
        if (!window.LIFELINE_EXAMPLE_PROFILE) return showToast('示例数据未加载');
        importLifelineJsonText(JSON.stringify(window.LIFELINE_EXAMPLE_PROFILE), { slot: 'snapshot' });
        dlg.close();
      };
    }
    const rd = document.getElementById('bkResetDemo');
    if (rd) {
      rd.onclick = () => {
        localStorage.removeItem(lsk('data'));
        localStorage.removeItem(lsk('hist'));
        localStorage.removeItem(lsk('redo'));
        useData(DATA);
        dlg.close();
        showToast('已还原初始示例');
      };
    }
    dlg.querySelectorAll('[data-bkrev]').forEach((b) => {
      b.onclick = () => {
        const snap = hist[+b.dataset.bkrev];
        if (!snap) return;
        commit('回退到历史版本', () => {
          CUR = migrateDS(clone(snap.ds));
        });
        dlg.close();
      };
    });
    dlg.showModal();
  };

  const bkBtn = document.getElementById('backupBtn');
  if (bkBtn) bkBtn.onclick = openBackupDialog;

  // Global drag-and-drop overlay for .lifeline.json
  function setupGlobalDropImport() {
    if (document.getElementById('lfDropOverlay')) return;
    const style = document.createElement('style');
    style.textContent = `
      .lf-drop-ov{position:fixed;inset:0;z-index:9999;display:none;align-items:center;justify-content:center;background:rgba(10,132,255,.16);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px)}
      .lf-drop-ov.on{display:flex}
      .lf-drop-box{padding:28px 36px;border-radius:24px;border:2px dashed #0a84ff;background:var(--glass-card,#fff);color:var(--ink,#0f172a);text-align:center;box-shadow:0 20px 50px rgba(0,0,0,.18)}
      .lf-drop-box b{display:block;font-size:18px;margin-bottom:6px}
      .lf-drop-box span{font-size:13px;opacity:.75}
      .lf-priv-pill{width:100%;display:flex;align-items:center;justify-content:center;gap:6px;padding:6px 8px;border-radius:10px;border:1px solid var(--line,rgba(15,23,42,.1));background:rgba(22,163,74,.08);color:var(--green-ink,#15803d);font-size:11.5px;font-weight:600;cursor:pointer;margin-bottom:6px}
      .lf-priv-pill:hover{background:rgba(22,163,74,.14)}
      @media (max-width:899px){
        .lf-priv-pill{display:none!important}
      }
      body.rail-mini .lf-priv-pill{display:none!important}
    `;
    document.head.appendChild(style);

    const ov = document.createElement('div');
    ov.id = 'lfDropOverlay';
    ov.className = 'lf-drop-ov';
    ov.innerHTML = `<div class="lf-drop-box"><b>松手导入 .lifeline.json 账号档案</b><span>纯本地解析并出图 · 数据绝不上传任何服务器</span></div>`;
    document.body.appendChild(ov);

    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      dragDepth++;
      ov.classList.add('on');
    });
    window.addEventListener('dragover', (e) => {
      if (!e.dataTransfer?.types?.includes('Files')) return;
      e.preventDefault();
    });
    window.addEventListener('dragleave', () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) ov.classList.remove('on');
    });
    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      ov.classList.remove('on');
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          importFileText(String(r.result || '{}'));
        } catch {
          showToast('拖入的文件不是有效的 .lifeline.json 档案');
        }
      };
      r.readAsText(file);
    });
  }

  function injectPrivacyBadge() {
    const foot = document.querySelector('.rail-foot');
    if (!foot || document.getElementById('lfPrivBadge')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'lfPrivBadge';
    btn.className = 'lf-priv-pill';
    btn.title = '保存或恢复档案';
    btn.innerHTML = '<span>🔒 本地保存 · 备份</span>';
    btn.onclick = () => openBackupDialog();
    foot.insertBefore(btn, foot.firstChild);
  }

  function registerPwaSw() {
    if (!['http:', 'https:'].includes(location.protocol)) return;
    document.head.append(Object.assign(document.createElement('link'), { rel: 'manifest', href: './manifest.webmanifest' }));
    if (!window.__LIFELINE_LOCAL_SYNC__ && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  function drawPocketFocus(svg,cid,incoming,outgoing) {
    let paths = '', cards = '', labels = '';
    function side(edges,up) {
      const grouped = new Map();
      for (const e of edges) {
        const id = up ? e.a : e.b;
        if (!grouped.has(id)) grouped.set(id,[]);
        grouped.get(id).push(e);
      }
      const entries = [...grouped];
      const rank = ([id,list]) => Number(G.losses.includes(id))*100 + Number(list.some(e => e.k === 'login' || e.k === 'viaAccount'))*10 + Number(!!BY[id].starred);
      entries.sort((a,b) => rank(b)-rank(a));
      if (!entries.length) return;
      const y = up ? 36 : 266, line = up ? 20 : 350;
      labels += `<text x="8" y="${line}" font-size="13" fill="var(--sub)">${up ? '它依赖的入口' : '依赖它的账号'}</text>`;
      if (entries.length > 2) labels += `<g role="button" tabindex="0" data-more="${up ? 'up' : 'down'}">
        <rect x="220" y="${line-20}" width="124" height="30" rx="15" fill="var(--blue-bg)"/>
        <text x="282" y="${line}" text-anchor="middle" font-size="13" fill="var(--accent)">查看全部 ${entries.length} 项 ›</text></g>`;
      entries.slice(0,2).forEach(([id,links],idx) => {
        const x = entries.length === 1 ? 94 : idx ? 184 : 4;
        const e = links[0], label = [...new Set(links.map(l => l.groupSize > 1 ? '组合登录' : l.k === 'viaAccount' ? '用它登录' : KNS[l.k] || l.k))].join(' · ');
        const sx = x+81, tx = entries.length === 1 ? 175 : idx ? 224 : 126;
        const d = up ? `M${sx},94 C${sx},130 ${tx},117 ${tx},148` : `M${tx},209 C${tx},242 ${sx},230 ${sx},263`;
        paths += `<path data-ea="${esc(e.a)}" data-eb="${esc(e.b)}" data-rel="${esc(e.k)}" d="${d}" stroke="${edgeColor(e)}" marker-end="url(#mapArrow)" fill="none" stroke-width="2.1"/>`;
        labels += `<text class="pocket-label" x="${(tx+sx)/2}" y="${up ? 126 : 240}" font-size="13" fill="var(--ink)" text-anchor="middle">${esc(label)}</text>`;
        cards += drawCardSvg(id,BY[id],x,y,162,58,id === G.sel,false);
      });
    }
    side(incoming,true); side(outgoing,false);
    svg.innerHTML = `<defs><marker id="mapArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path fill="context-stroke" d="M0 0 L10 5 L0 10Z"/></marker></defs>` + paths + labels + cards + drawCardSvg(cid,BY[cid],71,151,208,58,!G.sel || G.sel === cid,false);
    const top = incoming.length ? -5 : 145, end = outgoing.length ? 365 : 214;
    G.box = { x:0, y:top, w:350, h:end-top };
    const key = `compact:${cid}:${top}:${end}:${!!G.losses.length}:${!!G.sel}`;
    if (!G.view || G.boxKey !== key) {
      const w = svg.clientWidth, h = svg.clientHeight;
      const upper = G.losses.length ? 134 : 54, lower = G.sel ? 154 : 62;
      const scale = Math.max(.61,Math.min((w-6)/350,(h-upper-lower)/G.box.h,1.38));
      G.view = { x:175-w/(2*scale), y:(top+end)/2-(h+upper-lower)/(2*scale), w:w/scale,h:h/scale };
      G.boxKey = key;
    }
    applySvgView(svg);
  }

  function exitIntro() {
    if (!G.tour) return;
    guideMark('triedMap');
    G.tour = 0; G.losses = []; G.trial = null; G.view = null;
  }

  function drawIntro(svg) {
    const positions = { cm:[102,19], qq:[9,163], g1:[196,163], o1:[196,300] };
    const extra = G.tour === 3;
    const path = (a,b,d,label,x,y) => `<path data-ea="${a}" data-eb="${b}" d="${d}" stroke="var(--blue)" stroke-width="2" fill="none"/>
      <text class="demo-label" x="${x}" y="${y}" text-anchor="middle">${label}</text>`;
    svg.innerHTML = path('cm','qq','M182 75 C182 120 89 108 89 163','登录',90,108)
      + path('cm','g1','M182 75 C182 120 276 108 276 163','登录条件之一',287,108)
      + path('g1','o1','M276 219 V300','用 Google 登录',276,264)
      + (extra ? `<path d="M89 300 V219" stroke="var(--green-ink)" stroke-width="2" stroke-dasharray="5 4"/><text class="demo-label" x="89" y="264" text-anchor="middle">可尝试找回</text>
        <rect x="9" y="300" width="160" height="56" rx="16" stroke="var(--green-ink)" fill="var(--green-bg)"/><text x="89" y="333" font-size="15" text-anchor="middle" fill="var(--green-ink)">＋ 备用邮箱</text>` : '')
      + Object.entries(positions).map(([id,[x,y]]) => drawCardSvg(id,BY[id],x,y,160,56,id === 'cm',false)).join('');
    G.box = { x:0, y:0, w:365, h:375 };
    if (!G.view || G.boxKey !== 'intro') G.view = fitBox(svg,G.box);
    G.boxKey = 'intro'; applySvgView(svg);
  }

  function graphTools(n) {
    const demo = DATA === 'heavy' || DATA === 'light';
    if (!n || G.tour) return '';
    const migratable = n.isIdp || ['phone','mail','pay','net','dev','otp'].includes(n.cat);
    const count = (IN[n.id]?.length || 0) + (OUT[n.id]?.length || 0);
    const question = n.isAcc && !G.hideHint && !G.losses.length && (
      recurringPlan(n) && !n.pays?.some(p => p.cur) ? ['inspPickPayBtn','从哪里扣款？']
      : !n.loginPaths?.length ? ['inspAddLoginBtn','平时用什么登录？']
      : !n.recIds?.length && getPlatformRuleCapabilities(n).canAddRecovery ? ['inspAddRecBtn','有备用找回方式吗？'] : null);
    return `<button type="button" id="clearMapPick" aria-label="取消选择">×</button><button id="pullMap" aria-expanded="${!!G.expanded}"><b>${esc(shortName(n))}</b><span>${count} 条关系 · ${n.st === 'bad' ? '高风险' : n.st === 'warn' ? '需留意' : '查看详情'} ${G.expanded ? '⌄' : '⌃'}</span></button>
      <div class="map-acts">
        <button class="btn blue" id="gSimulate">${G.losses.includes(n.id) ? '恢复此项' : G.losses.length ? '同时失效' : '模拟失效'}</button>
        <button class="btn" id="mapLink">连线</button>
        ${migratable ? '<button class="btn" id="mapMove">换绑</button>' : ''}
        <button class="btn" id="mapEdit">编辑</button>
        <button class="btn" id="mapFocus">${G.mode === 'mm' && G.center === n.id ? '全景' : '聚焦'}</button>
      </div>
      ${question ? `<div class="ghost-q"><button class="lk" data-hint="${question[0]}">＋ ${question[1]}</button><button class="lk" id="hideHint">暂不提示</button></div>` : ''}
      ${demo ? '' : `<button class="lk" data-assist="${G.losses.length ? 'loss' : 'link'}" data-ref="${esc(n.id)}">让助手${G.losses.length ? '梳理恢复顺序' : '核对绑定'}</button>`}`;
  }

  function mapImpact() {
    const picks = G.losses;
    if (!picks.length) return null;
    if (!G.trial) return traceLoss(activeProfile,picks,activeDependencies);
    const { account, rel } = G.trial;
    const from = 'preview_' + Date.now();
    const preview = { ...activeProfile,
      assets:[...activeProfile.assets,{id:from,kind:'email',label:'假设独立邮箱'}],
      links:[...activeProfile.links,{from,to:account,rel}] };
    return traceLoss(preview,picks);
  }

  function bestAction() {
    // Rank single-route accounts by transitive login dependencies.
    const candidates = ENT.filter(n => n.isAcc && n.loginPaths?.length === 1 && n.loginPaths[0].length &&
      (n.lifecycle || 'active') === 'active' && getPlatformRuleCapabilities(n).filterLoginCands([{cat:'mail',col:'mail',id:'preview'}]).length);
    const score = n => {
      const reach = new Set([n.id]);
      for (const id of reach) for (const edge of OUT[id] || []) {
        if (edge.k === 'viaAccount' && BY[edge.b]?.loginPaths?.length === 1) reach.add(edge.b);
      }
      return reach.size;
    };
    const scores = new Map(candidates.map(n => [n.id,score(n)]));
    candidates.sort((a,b) => scores.get(b.id) - scores.get(a.id));
    const n = candidates[0];
    if (!n) return null;
    const id = n.loginPaths[0][0];
    return BY[id] ? { id, account:n.id, rel:'loginEmail' } : null;
  }

  function paintImpact(svg, impact) {
    const depth = new Map(G.losses.map(id => [id, 0]));
    for (const [id,link] of impact.lost) depth.set(id,(depth.get(link.from) || 0) + 1);
    const mark = (el,cls,id) => {
      el.style.setProperty('--delay', Math.min(6,depth.get(id) || 0) * 160 + 'ms');
      el.classList.add(cls);
    };
    svg.querySelectorAll('[data-gid]').forEach(el => {
      const id = el.dataset.gid;
      if (impact.down.has(id)) mark(el,'cut',id);
      else if (impact.degraded.has(id) || impact.payment.has(id)) mark(el,'affected',id);
      else if (G.trial?.account === id) mark(el,'spared',id);
    });
    svg.querySelectorAll('path[data-ea]').forEach(el => {
      const {ea,eb,rel} = el.dataset;
      if (impact.down.has(ea)) mark(el,'cut',ea);
      else if (impact.recoveries.get(eb)?.some(l => l.from === ea) ||
          (['viaAccount','login'].includes(rel) && impact.degraded.has(eb) &&
            impact.loginPaths[eb]?.some(p => p.status === 'available' && p.conditions.includes(ea)))) mark(el,'spared',eb);
    });
  }

  function rehearseBackup(action) {
    if (!action) return;
    exitIntro();
    G.trial = action; G.losses = [action.id]; G.sel = action.account;
    G.center = G.sel; G.mode = 'mm'; G.view = null; G.inspOpen = true; G.edit = false;
    switchMainTab('graph');
  }

  function mapNote(note,impact,n) {
    const demo = ['heavy','light'].includes(DATA);
    const start = '<button id="mapStart" class="btn sm">建我的图</button>';
    const assistant = '<button data-assist="link" class="btn sm">请助手建图</button>';
    const on = (id,fn) => { const el = note.querySelector('#'+id); if (el) el.onclick = fn; };
    const reset = () => { exitIntro(); G.losses = []; G.trial = null; G.sel = null; G.view = null; renderGraphView(); };
    if (G.tour) {
      const step = G.tour;
      note.innerHTML = `<div><small>互动示例　${step} / 3</small><b>${[
        '', '如果这个手机号突然不能用了？','QQ、Google 和 ChatGPT 的登录都会受影响',
        'QQ 多了一条找回途径，登录仍受影响'
      ][step]}</b></div><div class="note-buttons">${step < 3 ? `<button class="btn blue" id="tourNext">${step === 1 ? '试试看' : '试加备用邮箱'}</button>` : assistant}${start}<button id="tourSkip" class="lk">${step === 3 ? '看全图' : '跳过'}</button></div>`;
      on('tourNext', () => {
        G.tour++; G.losses = ['cm'];
        if (G.tour === 3) G.trial = {account:'qq', rel:'recover'};
        renderGraphView();
      });
      on('tourSkip',reset);
    } else if (impact) {
      const saved = G.trial ? traceLoss(activeProfile,G.losses,activeDependencies).lost.size - impact.lost.size : 0;
      note.innerHTML = `<div><small>全档案模拟 · ${G.losses.length} 项失效</small><b>${impact.lost.size} 个登录中断 · ${impact.payment.size} 个扣款受影响</b>
        ${G.trial ? `假设 ${esc(nm(G.trial.account))} 可用独立邮箱登录，少影响 ${saved} 个账号` : '点其他节点可叠加'}</div>
        <div class="note-buttons"><button class="btn sm" id="lossList">明细</button><button class="btn sm" id="lossUndo">撤一步</button><button class="btn sm" id="lossExit">退出</button></div>`;
      on('lossList', () => sheet29(`<h3>模拟影响</h3>${G.losses.map(id => `<p>假设失效 · ${esc(nm(id))}</p>`).join('')}
        ${[...impact.lost.keys()].map(id => `<p>${esc(nm(id))} · 登录中断${impact.recoveries.get(id)?.length ? '，可尝试找回' : ''}</p>`).join('')}
        ${[...impact.payment.keys()].map(id => `<p>${esc(nm(id))} · 扣款受影响</p>`).join('')}
        ${[...impact.degraded.keys()].map(id => `<p>${esc(nm(id))} · 部分条件受影响</p>`).join('')}`));
      on('lossUndo', () => { if (G.trial) G.trial = null; else G.losses.pop(); renderGraphView(); });
      on('lossExit', reset);
    } else if (!G.edit && !n && (G.tips || !ENT.length)) {
      const action = G.mode === 'full' ? bestAction() : null;
      note.innerHTML = `<div><small>${demo ? '示例档案' : '我的档案'}</small><b>${action ? `今天先核对 ${esc(nm(action.account))} 的备用登录` : ENT.length ? G.mode === 'mm' ? '点一次查看，再点沿线探索' : '点账号，查看谁依赖谁' : '从一个常用账号开始'}</b></div>
        <div class="note-buttons">${action ? '<button class="btn sm blue" id="tryBackup">试算影响</button>' : ''}
        ${demo || !ENT.length ? start + assistant : '<button class="btn sm" data-assist="audit">助手核对</button>'}</div>`;
      if (ENT.length) {
        note.insertAdjacentHTML('beforeend','<button id="closeMapTip" aria-label="关闭关系图提示" title="关闭提示，可在筛选中恢复">×</button>');
        on('closeMapTip', () => {
          G.tips = false;
          note.replaceChildren();
          localStorage.setItem('lf27.mapTips','off');
        });
      }
      on('tryBackup', () => rehearseBackup(action));
    }
    on('mapStart', () => hasMineAny() ? useData('mine') : openOnboarding());
  }

function bindMap(root, svg, n) {
    const on = (id,fn) => { const el = root.querySelector('#'+id); if (el) el.onclick = fn; };
    const redraw = () => renderGraphView();
    const add = () => openAddDialog('single');
    const pick = (id, expand = false) => {
      if (id.startsWith('G:')) { G.foldOne[id.slice(2)] = false; G.view = null; return redraw(); }
      if (id.startsWith('store:')) id = id.slice(6);
      if (!BY[id]) return;
      if (G.edit) return handleLinkPick(id);
      const focus = (G.sel === id && !expand);
      const intro = G.tour;
      exitIntro(); G.sel = id; G.expanded = expand; G.inspOpen = true;
      if (intro) {
        G.mode = 'mm'; G.center = id; G.hist = [id]; G.view = null;
      }
      if (focus) {
        G.mode = G.mode === 'mm' && G.center === id ? 'full' : 'mm';
        G.center = id; G.hist = [...G.hist.filter(x => x !== id),id];
        G.view = null;
      }
      redraw();
    };
    G.losses = G.losses.filter(id => BY[id]);
    const impact = mapImpact();
    if (!G.edit) mapNote(root.querySelector('#mapNote'),impact,n);
    if (G.tour) { G.view = fitBox(svg,G.box); applySvgView(svg); }
    on('clearMapPick', () => { G.sel = null; G.expanded = false; redraw(); });
    on('mapAdd',add);
    on('mapEdit',() => openAccountDrawer(n.id));
    on('mapFocus',() => pick(n.id));
    on('mapLink',() => {
      if (rejectSnapshotEdit()) return;
      G.edit = true; G.pickFrom = n.id; G.mode = 'full'; G.lens = 'all'; G.region = 'all'; G.view = null; redraw();
    });
    on('mapMove',() => {
      Object.assign(DRILL_STATE,{ mode:'change', cSrc:n.id, cRep:'', cAct:'replace', addOpen:false });
      switchMainTab('drill');
    });
    on('gSimulate',() => {
      G.losses = G.losses.includes(n.id) ? G.losses.filter(x => x !== n.id) : [...G.losses,n.id];
      G.trial = null; G.expanded = false;
      // Keep the current chain in view so a failure can be traced through it.
      redraw();
    });
    on('hideHint',() => { G.hideHint = true; redraw(); });
    const hint = root.querySelector('[data-hint]');
    if (hint) hint.onclick = () => {
      const button = root.querySelector('#'+hint.dataset.hint);
      if (!button) return openAccountDrawer(n.id);
      G.expanded = true; root.classList.add('expanded'); button.click();
    };
    const pull = root.querySelector('#pullMap');
    if (pull) {
      let y;
      pull.onclick = () => { G.expanded = !G.expanded; redraw(); };
      pull.onpointerdown = e => { y = e.clientY; pull.setPointerCapture(e.pointerId); };
      pull.onpointerup = e => {
        if (Math.abs(e.clientY - y) < 20) return;
        if (e.clientY > y) { G.sel = null; G.expanded = false; }
        else G.expanded = true;
        redraw();
      };
    }
    G.moved = false;
    let hold, down;
    svg.oncontextmenu = e => e.preventDefault();
    svg.onpointerdown = e => {
      clearTimeout(hold);
      down = e;
      if (e.isPrimary && !e.button && !G.tour) {
        const target = e.target.closest('[data-gid]');
        hold = setTimeout(() => {
          if (G.moved || !svg.isConnected || APP.tab !== 'graph') return;
          if (target) pick(target.dataset.gid,true);
          else if (e.target === svg) add();
        }, 540);
      }
    };
    svg.onpointermove = e => {
      if (down && Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY) > 6) clearTimeout(hold);
    };
    svg.onpointercancel = svg.onpointerleave = svg.onpointerup = () => { clearTimeout(hold); down = null; };
    svg.onkeydown = e => {
      if (['Enter',' '].includes(e.key)) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click',{bubbles:true})); }
    };
    svg.onclick = e => {
      if (G.moved) return;
      const more = e.target.closest('[data-more]');
      if (more) {
        const up = more.dataset.more === 'up';
        const ids = [...new Set((up ? IN[G.center] : OUT[G.center]).map(link => up ? link.a : link.b))];
        return sheet29(`<h3>${up ? '依赖的入口' : '依赖它的账号'}</h3>${ids.map((id,i) => `<button class="cluster-item" data-index="${i}">${hIcon(iconKey(BY[id]),26)}${esc(nm(id))}</button>`).join('')}`, body => {
          body.querySelectorAll('[data-index]').forEach(btn => btn.onclick = () => { closeSheet29();
            const id = ids[btn.dataset.index];
            G.center = id; G.view = null; G.sel = null;
            pick(id); });
        });
      }
      const node = e.target.closest('[data-gid]');
      if (node) return pick(node.dataset.gid);
      const link = e.target.closest('[data-ea]');
      if (link && !G.tour && !G.edit) {
        const { ea,eb } = link.dataset;
        if (ea.startsWith('G:') || eb.startsWith('G:')) return pick(ea.startsWith('G:') ? ea : eb);
        if (eb.startsWith('store:')) return pick(eb);
        const source = BY[ea.replace(/^store:/,'')];
        if (source && BY[eb]) return relationSheet(source,BY[eb]);
      }
      if (n || G.edit) { G.sel = null; G.expanded = false; G.pickFrom = null; G.edit = false; redraw(); }
    };
    if (!G.tour) svg.querySelectorAll('path[data-ea]').forEach(path => {
      const {ea,eb,rel} = path.dataset;
      const hit = path.cloneNode();
      hit.setAttribute('class','edge-hit'); hit.setAttribute('role','button'); hit.setAttribute('tabindex','0');
      hit.setAttribute('aria-label',`${nm(ea)} → ${nm(eb)} ${KNS[rel] || '付款'}`);
      path.after(hit);
      if (G.mode === 'full' && innerWidth < 900) return;
      if (G.mode === 'mm' && innerWidth < 900) return;
      if (G.mode !== 'mm' && ea !== n?.id && eb !== n?.id) return;
      const point = path.getPointAtLength(path.getTotalLength() * .5);
      path.insertAdjacentHTML('afterend',`<text class="edge-name" text-anchor="middle" x="${point.x}" y="${point.y+4}">${esc(KNS[rel] || '付款')}</text>`);
    });
    if (impact) paintImpact(svg,impact);

    // Touch pan and pinch zoom.
    svg.style.touchAction = 'none';
    let touchState = null;
    const distOf = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    svg.addEventListener('touchstart', (e) => {
      if (!G.view || !G.box) return;
      if (e.touches.length === 1) {
        touchState = {
          kind: 'pan',
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          v: { ...G.view },
        };
        G.moved = false;
      } else if (e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = e.touches;
        touchState = {
          kind: 'pinch',
          dist: Math.max(10, distOf(a, b)),
          cx: (a.clientX + b.clientX) / 2,
          cy: (a.clientY + b.clientY) / 2,
          v: { ...G.view },
        };
        G.moved = true;
      }
    }, { passive: false });

    svg.addEventListener('touchmove', (e) => {
      if (!touchState || !G.view || !G.box) return;
      const r = svg.getBoundingClientRect();
      if (!r.width || !r.height) return;
      if (touchState.kind === 'pan' && e.touches.length === 1) {
        const dx = e.touches[0].clientX - touchState.x;
        const dy = e.touches[0].clientY - touchState.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) {
          G.moved = true;
          e.preventDefault();
          G.view.x = touchState.v.x - (dx * touchState.v.w) / r.width;
          G.view.y = touchState.v.y - (dy * touchState.v.h) / r.height;
          queueSvgView(svg);
        }
      } else if (touchState.kind === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const [a, b] = e.touches;
        const d = Math.max(10, distOf(a, b));
        const ratio = touchState.dist / d;
        const nw = Math.min(Math.max(touchState.v.w * ratio, 220), G.box.w * 4);
        const nh = (nw * touchState.v.h) / touchState.v.w;
        const px = (touchState.cx - r.left) / r.width;
        const py = (touchState.cy - r.top) / r.height;
        G.view.x = touchState.v.x + (touchState.v.w - nw) * px - ((a.clientX + b.clientX) / 2 - touchState.cx) * nw / r.width;
        G.view.y = touchState.v.y + (touchState.v.h - nh) * py - ((a.clientY + b.clientY) / 2 - touchState.cy) * nh / r.height;
        G.view.w = nw;
        G.view.h = nh;
        queueSvgView(svg);
      }
    }, { passive: false });

    svg.ontouchcancel = svg.ontouchend = e => {
      if (!e.touches.length) { touchState = null; return; }
      const t = e.touches[0];
      touchState = { kind:'pan', x:t.clientX, y:t.clientY, v:{ ...G.view } };
    };
  }

  document.addEventListener('click', e => {
    const button = e.target.closest('[data-assist]');
    if (!button) return;
    const { platform, assist, ref } = button.dataset;
    if (assist === 'platform' && dgKey(platform)) {
      const prompt = `请查阅 ${dgName(platform)} 的公开帮助文档，核对登录、找回和付款规则。给出原文链接、核对日期、适用范围，并标明未确认或冲突的说法。`;
      return sheet29('<h3>请助手查原文</h3><p>仅包含公开平台名称。</p><textarea rows="5" readonly></textarea><button class="btn blue">复制问题</button>', body => {
        const box = body.querySelector('textarea');
        box.value = prompt;
        body.querySelector('button').onclick = async () => {
          try { await navigator.clipboard.writeText(prompt); body.querySelector('button').textContent = '已复制'; }
          catch { box.select(); }
        };
      });
    }
    openAssistant({ assist, ref });
  });

  async function checkUrlHashProfile() {
    const match = /[#&](pz?)=([A-Za-z0-9_-]+)/.exec(location.hash);
    if (!match) return false;
    try {
      const obj = await decodeProfileBase64Url(match[2], match[1] === 'pz');
      if (!isLifelineProfile(obj)) throw new Error('无效档案');
      if (obj.privacy !== 'structure') obj.privacy = 'masked';
      importLifelineJsonText(JSON.stringify(obj), { toast: '已从直达链接载入只读快照' });
      history.replaceState(null, '', location.pathname + location.search + '#tab=graph');
      return true;
    } catch {
      showToast('直达链接中的档案解析失败');
      return false;
    }
  }

  async function startLocalSyncIfAvailable() {
    if (!window.__LIFELINE_LOCAL_SYNC__ || localStorage.getItem('lf27.syncConflict')) return;
    const poll = async (initial = false) => {
      if (localStorage.getItem('lf27.syncConflict')) return;
      if (!initial && (document.visibilityState !== 'visible' || _localSync.busy || _localSync.conflicted || DATA !== 'mine' && !(DATA === 'snapshot' && _localSync.readOnly))) return;
      try {
        const revision = loadedRevision, slot = DATA;
        const response = await fetch('/api/profile', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (localStorage.getItem('lf27.syncConflict') || revision !== loadedRevision || slot !== DATA || _localSync.busy || !isLifelineProfile(data.profile) || (!initial && data.signature === _localSync.signature)) return;
        _localSync.enabled = true;
        _localSync.file = data.file;
        _localSync.readOnly = ['masked', 'structure'].includes(data.profile.privacy);
        const badge = document.getElementById('lfPrivBadge');
        if (badge) badge.textContent = '🔄 本地联动中 · 自动同步';
        if (!initial && (document.querySelector('dialog[open]') || DATA !== 'mine' && !_localSync.readOnly)) {
          return;
        }
        importLifelineJsonText(JSON.stringify(data.profile), { quietSync: true, toast: '已载入本地联动档案' });
        _localSync.signature = data.signature;
      } catch { if (initial) showToast('读取本地联动档案失败'); }
    };
    await poll(true);
    setInterval(poll, 2500);
  }

  function openOnboarding() {
    const dlg = document.getElementById('dlgOnboarding');
    const firstKind = dlg.querySelector('#firstKind');
    const alias = dlg.querySelector('#firstAlias');
    firstKind.onchange = () => {
      alias.placeholder = firstKind.value === 'phone' ? '旧号（只需别名）' : '主邮箱（只需别名）';
    };
    dlg.querySelector('#firstLink').onsubmit = event => {
      event.preventDefault();
      const service = dlg.querySelector('#firstService').value.trim();
      if (!service) return dlg.querySelector('#firstService').focus();
      const kind = firstKind.value;
      const label = alias.value.trim() || (kind === 'phone' ? '旧号' : '主邮箱');
      const role = dlg.querySelector('#firstRole').value;
      const pending = role === 'unknown';
      const starter = loadDS('mine');
      if (starter.accs.length || starter.bases.length) {
        dlg.close();
        useData('mine');
        return showToast('已有个人档案，请从录入继续添加');
      }
      const source = BS_INIT('first_source', kind, label, '', '');
      const account = AC_INIT('first_account', inferFamByName(service), service, {
        pwPlace: '没填', loginPaths: role === 'login' ? [[source.id]] : [],
        recIds: role === 'recover' ? [source.id] : [], pendingCheck: pending,
        note: pending ? '待核对「' + label + '」的用途' : ''
      });
      dlg.close();
      useData('mine');
      if (!commit('建立第一张关系图', ds => {
        ds.bases.push(source);
        ds.accs.push(account);
      })) return;
      G.sel = source.id;
      G.center = account.id;
      G.hist = [account.id];
      G.mode = pending ? 'full' : 'mm';
      G.view = null;
      G.boxKey = '';
      switchMainTab('graph');
      showToast(pending ? '已记录待核对项，确认用途后再连线' : '已建图，点「模拟失效」检查这个入口');
    };
    dlg.querySelector('#onboardStarter').onclick = () => {
      if (hasMineAny()) { dlg.close(); useData('mine'); return; }
      const starter = profileToInternalDS({ format: 'lifeline-profile/0.1', privacy: 'full', accounts: [], links: [], assets: [
        { id: 'main_email', kind: 'email', label: '主力邮箱' },
        { id: 'main_phone', kind: 'phone', label: '主力手机号' },
        { id: 'main_card', kind: 'card', label: '主力付款卡' },
      ] });
      dlg.close();
      applyImportedDS(starter, '已创建轻量起手档案');
    };
    dlg.querySelector('#onboardAssistant').onclick = () => { dlg.close(); openAssistant(); };
    dlg.querySelector('#onboardHeavy').onclick = () => { dlg.close(); useData('heavy'); };
    dlg.querySelector('#onboardImport').onclick = () => {
      dlg.close();
      openBackupDialog();
      document.getElementById('bkChooseFile').click();
    };
    dlg.querySelector('#onboardNotes').onclick = () => { dlg.close(); useData('mine'); openAddDialog('paste'); };
    dlg.showModal();
  }

  function injectHelpNavAndView() {
    const mainEl = document.querySelector('main.main');
    if (mainEl && !document.getElementById('vHelp')) {
      const sec = document.createElement('section');
      sec.className = 'view';
      sec.id = 'vHelp';
      sec.setAttribute('aria-label', '指南');
      mainEl.appendChild(sec);
    }

    const nav = document.getElementById('navTabs');
    if (nav && !document.getElementById('navHelpBtn')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nav-tab';
      btn.id = 'navHelpBtn';
      btn.dataset.tab = 'help';
      btn.title = '使用指南与反馈';
      btn.innerHTML = `<i class="ic-g"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .8c0 1.7-2.5 2-2.5 3.7M12 17h.01"/></svg></i><span>指南</span>`;
      btn.onclick = () => switchMainTab('help');
      nav.appendChild(btn);
    }

    function injectGuideCss() {
      if (document.getElementById('lfGuideCss')) return;
      const st = document.createElement('style');
      st.id = 'lfGuideCss';
      st.textContent = `
        .gd{max-width:780px;margin:0 auto;padding:10px 0 32px;color:var(--ink29)}
        .gd h1{font-size:28px;line-height:1.25;font-weight:800;letter-spacing:-.025em;margin:0 0 8px}
        .gd-lead{font-size:15px;line-height:24px;color:var(--sub29);margin:0 0 22px;max-width:60ch}
        .gd h2{font-size:13px;font-weight:700;letter-spacing:.02em;color:var(--mute);margin:26px 0 10px 6px}
        .gd-steps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
        .gd-step{display:flex;flex-direction:column;gap:10px;padding:18px;border-radius:20px}
        .gd-step-top{display:flex;align-items:center;gap:9px}
        .gd-num{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;font-size:13px;font-weight:700;background:var(--accent);color:var(--accent-ink);flex:none}
        .gd-step.done .gd-num{background:var(--green29);color:#fff}
        .gd-step b{font-size:15.5px;line-height:1.3}
        .gd-step p{margin:0;font-size:13.5px;line-height:21px;color:var(--sub29);flex:1}
        .gd-step .btn{align-self:flex-start}
        .gd-box{border-radius:20px;padding:18px 20px}
        .gd-box p{margin:0 0 12px;font-size:14px;line-height:22px;color:var(--sub29)}
        .gd-lgs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 14px;margin:0}
        .gd-lg{display:flex;gap:8px;align-items:flex-start;font-size:12.5px;line-height:18px}
        .gd-lg i{flex:none;width:22px;margin-top:8px;height:0}
        .gd-lg b{display:block;font-size:13px;color:var(--ink29)}.gd-lg span{color:var(--sub29)}
        .gd-group{border-radius:20px;overflow:hidden}
        .gd-item{border:0;border-radius:0 !important;box-shadow:none !important;margin:0}
        .gd-item + .gd-item{border-top:1px solid var(--line)}
        .gd-item summary{display:flex !important;align-items:center;justify-content:space-between;gap:12px;padding:15px 18px !important;border-radius:0 !important;font-size:14.5px;font-weight:600;color:var(--ink29);width:100%}
        .gd-item summary::before{display:none !important;content:none !important}
        .gd-item summary:hover{background:var(--lg-well)}
        .gd .chev{width:16px;height:16px;flex:none;color:var(--mute);transition:transform 200ms cubic-bezier(.22,1,.36,1)}
        .gd-item[open] .chev{transform:rotate(90deg)}
        .gd-item-b{padding:0 18px 16px;font-size:13.5px;line-height:22px;color:var(--sub29)}
        .gd-item-b ol{margin:0 0 10px;padding-left:18px}
        .gd-item-b li{margin-bottom:4px}
        .gd-item-b p{margin:0 0 10px}
        .gd-item-b .btn{margin-top:4px}
        .gd code{font-size:12.5px;background:var(--lg-well);border-radius:6px;padding:1px 6px}
        @media (max-width:720px){
          .gd h1{font-size:24px}
          .gd-steps,.gd-lgs{grid-template-columns:1fr}
        }
      `;
      document.head.appendChild(st);
    }

    function renderHelpView() {
      const root = document.getElementById('vHelp');
      if (!root) return;
      injectGuideCss();
      const g = guideGet();
      let hasMine = false;
      try { hasMine = hasMineAny() && (loadDS('mine')?.accs || []).length > 0; } catch (e) { /* ignore */ }
      const guideDS = ['heavy', 'light'].includes(DATA) ? CUR : loadDS('heavy');
      const target = guideDS.bases.find(b => b.cat === 'phone');
      const sample = target && traceLoss(internalDSToProfile(guideDS, 'full'), [target.id]);
      const affected = sample ? new Set([...sample.lost.keys(), ...sample.payment.keys(), ...sample.degraded.keys()]).size : 0;
      const done = { drill: !!g.drill, build: hasMine, backup: hasMine && !!g.mineExported };

      const chevSvg = '<svg class="chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
      const step = (n, key, title, body, goKey, goText) => `
        <div class="gd-step lg ${done[key] ? 'done' : ''}">
          <div class="gd-step-top"><span class="gd-num">${done[key] ? ic29('check', 15) : n}</span><b>${title}</b></div>
          <p>${body}</p>
          <button type="button" class="btn sm blue" data-go="${goKey}">${goText}</button>
        </div>`;

      const item = (title, bodyHtml) => `<details class="gd-item"><summary><span>${title}</span>${chevSvg}</summary><div class="gd-item-b">${bodyHtml}</div></details>`;

      root.innerHTML = `<div class="gd">
        <h1>使用指南</h1>
        <p class="gd-lead">Lifeline 帮你理清每个账号靠什么登录、找回和扣费；所有推演只在本地计算，不会上传你的个人数据。</p>

        <h2>三步上手</h2>
        <div class="gd-steps">
          ${step(1, 'drill', '试一次停号演练', `用示例看看停用「${esc(target?.name || '主力手机号')}」会波及哪 ${affected} 个号。`, 'drill', '开始演练')}
          ${step(2, 'build', hasMine ? '查看我的关系图' : '记下第一条关系', hasMine ? '随时补充备用找回与扣款日，补齐红线死穴。' : '只填别名，如「旧号 → 工作邮箱」，不用写密码。', 'mine', hasMine ? '打开我的图' : '开始建图')}
          ${step(3, 'backup', '留一份加密备份', '换设备或重装前导出加密 JSON，口令自己另存。', 'personalBackup', '打开备份')}
        </div>

        <h2>顺着箭头看依赖</h2>
        <div class="gd-box lg">
          <div class="guide-path"><b>${hIcon('phone',30)}手机号</b><span>登录</span><b>${hIcon('google',30)}Google</b><span>授权登录</span><b>${hIcon('openai',30)}ChatGPT</b></div>
          <p>假如这个号码停用，先检查 Google 还有哪些登录方式，再看 ChatGPT 能否继续使用。</p>
          <p>点节点选「模拟失效」，再点其他节点可以叠加。退出模拟，原有记录不变。</p>
          <button class="btn sm blue" data-go="graph">去关系图试试</button>
        </div>

        <h2>常见用法</h2>
        <div class="gd-group lg">
          ${item('批量导入已有账号，不想一个个填', `
            <ol>
              <li>点「＋ 录入」→ 选「导入清单」，上传已删掉密码列的 <code>url,username</code> CSV；</li>
              <li>或选「粘贴笔记」，每行写一条（如 <code>ChatGPT demo@example.com</code>）自动识别；</li>
              <li>也可以把整理任务发给你的 AI 助手，把回复粘回来自动预览。</li>
            </ol>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-go="add">去批量录入</button><button type="button" class="btn sm" data-go="copyprompt">找助手帮忙</button></div>
          `)}
          ${item('准备换手机号、换卡，或已经登不进去', `
            <p>打开「假如出事」：选「换绑清单」可按顺序逐个核实要改绑的平台；选「模拟失效」可排查还有哪些备用登录与找回入口。</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-go="change">查看换绑清单</button><button type="button" class="btn sm" data-go="loss">模拟账号失效</button></div>
          `)}
          ${item('离线安装到手机桌面与脱敏分享', `
            <p>在手机浏览器选「添加到主屏幕」即可离线使用；想发帖求助时，在「备份」里选「导出纯拓扑」或「复制脱敏直达链接」，自动隐藏个人标签和尾号。</p>
            <button type="button" class="btn sm" data-go="backup">打开备份与导出</button>
          `)}
          ${item('隐私边界与「待核实」说明', `
            <p>个人档案只保存在你当前浏览器的本地存储中，网页不会自动上传。标为「待核实」的平台规则表示来源不足或存在争议，操作前请先以平台官网为准。</p>
          `)}
        </div>

        <h2>资料核查与更多</h2>
        <div class="list29 lg">
          <button type="button" class="row29 tap" data-go="atlas"><div class="row29-b"><b>核实平台规则（Atlas）</b><span>查看平台官方出处或提交公开纠错</span></div>${chevSvg}</button>
          <a class="row29 tap" href="https://github.com/RenEleanore/lifeline/issues/new?title=%5BBug%5D%20" target="_blank" rel="noopener" style="text-decoration:none"><div class="row29-b"><b>反馈 Bug 或体验建议</b><span>在 GitHub Issues 提交问题</span></div>${chevSvg}</a>
          <a class="row29 tap" href="https://github.com/RenEleanore/lifeline" target="_blank" rel="noopener" style="text-decoration:none"><div class="row29-b"><b>开源仓库与 AI Skill</b><span>RenEleanore/lifeline · 规则库与推演引擎</span></div>${chevSvg}</a>
        </div>

        <details class="more29d" style="margin-top:18px">
          <summary>名词解释</summary>
          <div class="list29 lg">
            ${Object.entries(GLOSS).map(([w, d]) => `<div class="row29"><div class="row29-b"><b>${esc(w)}</b><span>${esc(d)}</span></div></div>`).join('')}
          </div>
        </details>
      </div>`;

      root.onclick = async (ev) => {
        const toc = ev.target.closest('[data-toc]');
        if (toc) {
          document.getElementById(toc.dataset.toc)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        const go = ev.target.closest('[data-go]');
        if (!go) return;
        const t = go.dataset.go;
        if (['mine', 'personalBackup', 'add', 'change', 'loss'].includes(t)) {
          if (!hasMineAny() && t !== 'add') return openOnboarding();
          if (DATA !== 'mine') useData('mine');
          if (t === 'add') return openAddDialog();
          if (t === 'personalBackup') return openBackupDialog();
          if (t === 'mine') return switchMainTab('graph');
          DRILL_STATE.mode = t === 'change' ? 'change' : 'sim';
          DRILL_STATE.dsel = [];
          return switchMainTab('drill');
        }
        if (t === 'atlas') openAtlas();
        else if (t === 'backup') openBackupDialog();
        else if (t === 'copyprompt') openAssistant();
        else if (t === 'drill') {
          if (CUR !== guideDS && !['heavy', 'light'].includes(DATA)) useData('heavy');
          DRILL_STATE.mode = 'sim'; DRILL_STATE.k29 = 'phone'; DRILL_STATE.dsel = target ? [target.id] : [];
          switchMainTab('drill');
        } else switchMainTab(t);
      };
    }

    const _origSwitchMainTabIo = switchMainTab;
    switchMainTab = function (tabId) {
      if (tabId === 'help') {
        APP.tab = 'help';
        document.querySelectorAll('.view').forEach((v) => v.classList.remove('on'));
        document.getElementById('vHelp')?.classList.add('on');
        document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('on', t.dataset.tab === 'help'));
        renderHelpView();
        return;
      }
      document.getElementById('vHelp')?.classList.remove('on');
      document.getElementById('navHelpBtn')?.classList.remove('on');
      _origSwitchMainTabIo(tabId);
    };

    openAboutDialog = () => switchMainTab('help');
    const abBtn = document.getElementById('aboutBtn');
    if (abBtn) abBtn.onclick = () => switchMainTab('help');
  }

  setupGlobalDropImport();
  injectPrivacyBadge();
  injectHelpNavAndView();
  registerPwaSw();

  const hasProfileHash = /[#&]pz?=/.test(location.hash);
  if (hasProfileHash) checkUrlHashProfile();
  else {
    if (!/#tab=\w+/.test(location.hash)) {
      if (!window.__LIFELINE_LOCAL_SYNC__ && !hasMineAny() && DATA === 'heavy' && !localStorage.getItem('lf27.data.heavy') && !guideGet().triedMap) G.tour = 1;
      switchMainTab('graph');
    }
    if (window.__LIFELINE_LOCAL_SYNC__) startLocalSyncIfAvailable();
    else if (!hasMineAny() && localStorage.getItem('lf27.assistant.mine')) useData('mine');
  }

  if (window.__LF_V27__) {
    Object.assign(window.__LF_V27__, {
      switchMainTab,
      isLifelineProfile,
      profileToInternalDS,
      internalDSToProfile,
      importLifelineJsonText,
      encodeProfileBase64Url, decodeProfileBase64Url,
    });
  }
