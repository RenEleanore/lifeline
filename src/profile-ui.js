/* ==================== v29_profile_io: lifeline-profile/0.1 双向适配器 · 拖拽导入 · PWA ==================== */
  function guideGet() { try { return JSON.parse(localStorage.getItem('lf27.guide') || '{}'); } catch (e) { return {}; } }
  function guideMark(k) { try { const g = guideGet(); g[k] = 1; localStorage.setItem('lf27.guide', JSON.stringify(g)); } catch (e) { /* ignore */ } }
  const AI_MAP_PROMPT = '请把我接下来粘贴的备忘录转换成 lifeline-profile/0.1 JSON，字段包含 format、privacy: "masked"、accounts、assets、links。为节点分配稳定 ID，用 from → to 记录 loginVia、loginEmail、loginPhone、verifyPhone、twofa、recover、pays、network 或 device。隐藏邮箱本地部分与完整号码，删除密码和验证码。已有档案只返回 lifeline-patch/0.1，使用 operations 数组列出实际修改。资料不足请标为 unsure。';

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
    bar.hidden = DATA !== 'snapshot' && !count;
    if (DATA === 'snapshot') {
      bar.innerHTML = `<span role="status">当前为${CUR._profileMeta?.privacy === 'structure' ? '纯拓扑' : '脱敏'}／只读快照</span>
        <button type="button" class="btn sm" id="snapshotCopy">另存为可编辑副本</button>
        <button type="button" class="btn sm" id="snapshotBack">${hasMineAny() ? '切回我的档案' : '切回示例'}</button>`;
      bar.querySelector('#snapshotCopy').onclick = () => {
        if (localStorage.getItem('lf27.data.copy') && !confirm('覆盖上次另存的可编辑副本？')) return;
        applyImportedDS(CUR, '已另存为可编辑副本', { slot: 'copy', editable: true });
      };
      bar.querySelector('#snapshotBack').onclick = () => useData(hasMineAny() ? 'mine' : 'heavy');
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
      guideMark('exported');
      lset('unbacked', 0);
      renderProfileStatus();
    }
  }

  const _localSync = { enabled: false, signature: '', file: '', busy: false, pending: null, conflicted: false };

  function noteProfileEdit() {
    if (!['mine', 'copy'].includes(DATA)) return;
    lset('unbacked', lget('unbacked', 0) + 1);
    renderProfileStatus();
    pushLocalSync();
  }

  async function pushLocalSync() {
    if (!_localSync.enabled || _localSync.conflicted || DATA !== 'mine' || CUR._profileMeta?.privacy && CUR._profileMeta.privacy !== 'full') return;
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

  function applyImportedDS(ds, toastText, opts = {}) {
    const snapshot = !opts.editable && ['masked', 'structure'].includes(ds._profileMeta?.privacy);
    DATA = snapshot ? 'snapshot' : opts.slot || 'mine';
    CUR = ds;
    if (!snapshot) {
      lset('data', CUR);
      if (!opts.quietSync) noteProfileEdit();
    }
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

  // Upgrade openBackupDialog with lifeline-profile/0.1 import/export, clipboard copy & paste-to-render
  openBackupDialog = function () {
    const dlg = document.getElementById('dlgBackup');
    const hist = lget('hist', []);
    dlg.innerHTML = `<div class="sh-head"><div class="sh-title-row"><h2 id="dlgBkTitle">网盘备份、协议导入与撤销</h2><button type="button" class="btn sm ghost" id="bkX">✕</button></div></div>
      <div class="sh-body" style="display:grid;gap:12px">
        <div class="field-blk">
          <div class="field-hdr"><span>导出标准档案（lifeline-profile/0.1）</span><span class="mute">三档隐私</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn sm blue" id="bkExpFull">导出全量 (.lifeline.json 存网盘)</button>
            <button type="button" class="btn sm" id="bkExpMasked">导出脱敏版 (masked 喂 AI)</button>
            <button type="button" class="btn sm" id="bkExpStruct">导出纯拓扑 (structure)</button>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
            <button type="button" class="btn sm" id="bkCopyMasked">📋 复制脱敏 JSON 给 AI</button>
            <button type="button" class="btn sm" id="bkCopyLink">🔗 复制脱敏直达链接</button>
            <button type="button" class="btn sm" id="bkCopyPrompt">复制 AI 一键建图提示词</button>
          </div>
          <span class="why">全量版含完整备注适合存个人网盘；脱敏版自动掩码邮箱与尾号、清空备注，可直接复制给手机/网页 AI 分析。</span>
        </div>
        <div class="field-blk">
          <div class="field-hdr"><span>导入档案（接网盘备份 / AI 聊天回复）</span></div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <label class="btn sm blue" style="cursor:pointer">导入 .lifeline.json / 备份文件<input type="file" id="bkImportInp" accept=".json,.lifeline.json" hidden></label>
            <button type="button" class="btn sm" id="bkLoadExample">体验标准协议示例（${window.LIFELINE_EXAMPLE_PROFILE.accounts.length} 个号）</button>
            ${DATA !== 'mine' ? '<button type="button" class="btn sm" id="bkResetDemo">重置当前示例</button>' : ''}
          </div>
          <div style="display:grid;gap:6px;margin-top:8px">
            <textarea id="bkPasteInp" rows="3" placeholder="手机/云端聊天不用找文件：粘贴完整档案或增量补丁 JSON（支持带 \`\`\`json 代码块）..." style="width:100%;padding:8px 10px;border-radius:10px;border:1px solid var(--line,rgba(15,23,42,.15));background:rgba(120,120,128,.06);color:inherit;font:12.5px/1.45 ui-monospace,SFMono-Regular,Consolas,monospace;resize:vertical"></textarea>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
              <span class="why" style="margin:0">也可把 .lifeline.json 文件直接拖进页面任意位置。</span>
              <button type="button" class="btn sm blue" id="bkPasteGo">解析并出图</button>
            </div>
          </div>
          <div id="bkPatchPreview" aria-live="polite"></div>
        </div>
        <div class="field-blk"><div class="field-hdr"><span>历史修改记录（最近 30 条，点击可回退）</span></div>
          ${hist.length ? hist.slice(0, 12).map((h, i) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:13px"><span><b>${esc(h.txt)}</b> <span class="mute">${esc(h.t)}</span></span><button type="button" class="btn sm" data-bkrev="${i}">恢复</button></div>`).join('') : '<span class="mute">暂无操作记录</span>'}
        </div>
        <div class="field-blk"><div class="field-hdr"><span>数据安全承诺</span></div><span class="why">${_localSync.enabled ? `当前处于本地联动模式，所有修改将实时同步到本机文件（${esc(_localSync.file)}），绝不上传外部服务器。` : '纯前端本地运行，你的账号、卡尾号与关系图仅存在当前浏览器本地，绝不上传任何服务器。'}</span></div>
      </div>`;

    document.getElementById('bkX').onclick = () => dlg.close();
    const fullExport = document.getElementById('bkExpFull');
    fullExport.disabled = DATA === 'snapshot';
    fullExport.onclick = () => {
      const p = internalDSToProfile(CUR, DATA === 'copy' ? CUR._profileMeta?.privacy || 'full' : 'full');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.lifeline.json`, true);
      showToast('✓ 已导出当前档案的完整备份');
    };
    document.getElementById('bkCopyPrompt').onclick = () => copyText(AI_MAP_PROMPT, '已复制 AI 一键建图提示词');
    document.getElementById('bkExpMasked').onclick = () => {
      const p = internalDSToProfile(CUR, 'masked');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.masked.lifeline.json`);
      showToast('✓ 已导出脱敏版（masked），可放心喂给 AI');
    };
    document.getElementById('bkExpStruct').onclick = () => {
      const p = internalDSToProfile(CUR, 'structure');
      downloadJsonFile(p, `lifeline-${DATA}-${today()}.structure.lifeline.json`);
      showToast('✓ 已导出纯拓扑版（structure）');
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
        if (encoded.startsWith('p=') && encoded.length > 12000) {
          showToast('档案较长（>12KB），建议点「复制脱敏 JSON 给 AI」');
          return;
        }
        const url = `${location.origin}${location.pathname}#${encoded}`;
        await navigator.clipboard.writeText(url);
        showToast('✓ 已复制脱敏直达链接（数据仅在 URL 本地解析）');
      } catch {
        showToast('复制链接失败，请检查浏览器剪贴板权限');
      }
    };
    const paste = document.getElementById('bkPasteInp');
    const preview = document.getElementById('bkPatchPreview');
    paste.oninput = () => { preview.textContent = ''; };
    document.getElementById('bkPasteGo').onclick = () => {
      if (!paste.value.trim()) return showToast('请先粘贴 JSON 内容');
      try {
        const raw = JSON.parse(extractJsonText(paste.value));
        if (isLifelineProfile(raw) || Array.isArray(raw?.bases)) {
          importLifelineJsonText(paste.value);
          dlg.close();
          return;
        }
        if (rejectSnapshotEdit()) return;
        const base = CUR;
        const current = internalDSToProfile(base, 'full');
        const signature = JSON.stringify({ ...current, updatedAt: null });
        const diff = previewProfilePatch(current, raw);
        const symbols = { add: '+ 新增', update: '~ 修改', remove: '− 删除' };
        preview.innerHTML = `<p><b>变更预览</b> · + 新增 ${diff.counts.add} / ~ 修改 ${diff.counts.update} / − 删除 ${diff.counts.remove}</p>
          <ol class="patch-diff">${diff.changes.map(change => {
            const item = change.after || change.before;
            const label = item.label || item.id || `${item.from} → ${item.to}（${item.rel}）`;
            const details = change.type === 'update'
              ? Object.entries({ ...change.before, ...change.after }).filter(([key]) => JSON.stringify(change.before[key]) !== JSON.stringify(change.after[key]))
                .map(([key]) => `${key}：${JSON.stringify(change.before[key]) ?? '空'} → ${JSON.stringify(change.after[key]) ?? '空'}`).join('；') : '';
            return `<li>${symbols[change.type]} ${esc(label)}${details ? `<br><span class="why">${esc(details)}</span>` : ''}</li>`;
          }).join('')}</ol>
          <button type="button" class="btn sm blue" id="bkApplyPatch" ${diff.changes.length ? '' : 'disabled'}>确认合并</button>`;
        document.getElementById('bkApplyPatch').onclick = () => {
          const latest = internalDSToProfile(CUR, 'full');
          if (CUR !== base || JSON.stringify({ ...latest, updatedAt: null }) !== signature) {
            preview.textContent = '档案已改变，请重新生成预览。';
            return;
          }
          diff.profile.privacy = CUR._profileMeta?.privacy || 'full';
          commit(`合并补丁（${diff.changes.length} 项）`, () => { CUR = profileToInternalDS(diff.profile); resetGraphSelection(); });
          dlg.close();
        };
      } catch (error) { preview.textContent = error.message; }
    };
    document.getElementById('bkImportInp').onchange = (ev) => {
      const f = ev.target.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          importLifelineJsonText(String(r.result || '{}'));
          dlg.close();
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
        importLifelineJsonText(JSON.stringify(window.LIFELINE_EXAMPLE_PROFILE));
        dlg.close();
      };
    }
    const rd = document.getElementById('bkResetDemo');
    if (rd) {
      rd.onclick = () => {
        localStorage.removeItem(lsk('data'));
        localStorage.removeItem(lsk('hist'));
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
      body.rail-mini .lf-priv-pill{display:none!important}
      @media (max-width:899px){
        .rail{-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
        .rail::before{-webkit-backdrop-filter:var(--lg-blur)!important;backdrop-filter:var(--lg-blur)!important}
        .lf-priv-pill{display:none!important}
        .dsw-sel{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .field-hdr>.mute{white-space:nowrap;flex:none}
        .sh-tabs,.seg,.me-sub-tabs{overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}
        .tbl-wrap,.me-tbl-wrap{max-width:100%;overflow-x:auto;-webkit-overflow-scrolling:touch}
        #vMe table{max-width:100%}
        #navTabs .nav-tab{flex:1 1 0;min-width:0;padding:4px 2px;font-size:12px}
        #navTabs .nav-tab span{white-space:nowrap}
      }
      @media (max-width:520px){
        .stats29{grid-template-columns:1fr!important}
      }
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
          importLifelineJsonText(String(r.result || '{}'));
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
    btn.title = '点击打开网盘备份 / 协议导入导出';
    btn.innerHTML = '<span>🔒 纯本地运行 · 不上传数据</span>';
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

  // Mobile-friendly floating focus bar + touch pan/pinch-zoom
  function injectQuickFocusCss() {
    if (document.getElementById('lfQuickFocusCss')) return;
    const st = document.createElement('style');
    st.id = 'lfQuickFocusCss';
    st.textContent = `
      .lf-qbar{position:absolute;top:10px;left:50%;transform:translateX(-50%);z-index:12;display:inline-flex;align-items:center;gap:6px;max-width:calc(100% - 20px);padding:5px 8px 5px 12px;border-radius:999px;background:var(--glass-card,rgba(255,255,255,.92));border:1px solid var(--line,rgba(15,23,42,.12));box-shadow:0 8px 24px rgba(15,23,42,.12);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);font-size:12.5px}
      .lf-qbar-name{font-weight:600;color:var(--ink,#0f172a);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:150px}
      .lf-qbar .btn{min-height:28px;padding:2px 10px;border-radius:999px;font-size:12px;white-space:nowrap}
      @media (max-width:640px){.lf-qbar{top:8px;bottom:auto;max-width:calc(100% - 16px)}.lf-qbar-name{max-width:110px}}
    `;
    document.head.appendChild(st);
  }

  function enhanceGraphTouchAndQuickBar() {
    const canvas = document.getElementById('gCanvas');
    const svg = document.getElementById('g');
    if (!canvas || !svg) return;

    // 1. Floating quick focus capsule
    const oldBar = document.getElementById('lfQuickFocus');
    if (oldBar) oldBar.remove();
    if (!G.edit) {
      let barHtml = '';
      if (G.mode === 'full' && G.sel && BY[G.sel]) {
        const node = BY[G.sel];
        barHtml = `<span class="lf-qbar-name">已选：${esc(shortName(node))}</span><button type="button" class="btn sm blue" id="lfQFocusBtn">🎯 聚焦</button><button type="button" class="btn sm" id="lfQEditBtn">编辑</button>`;
      } else if (G.mode === 'mm' && G.center && BY[G.center]) {
        const node = BY[G.center];
        barHtml = `<span class="lf-qbar-name">聚焦：${esc(shortName(node))}</span><button type="button" class="btn sm blue" id="lfQFullBtn">← 返回全景</button><button type="button" class="btn sm" id="lfQEditBtn">编辑</button>`;
      }
      if (barHtml) {
        const bar = document.createElement('div');
        bar.id = 'lfQuickFocus';
        bar.className = 'lf-qbar';
        bar.innerHTML = barHtml;
        canvas.appendChild(bar);
        const fBtn = document.getElementById('lfQFocusBtn');
        if (fBtn) {
          fBtn.onclick = (ev) => {
            ev.stopPropagation();
            if (!G.sel || !BY[G.sel]) return;
            G.mode = 'mm';
            G.center = G.sel;
            G.hist = [G.sel];
            G.view = null;
            G.boxKey = '';
            renderGraphView();
          };
        }
        const fullBtn = document.getElementById('lfQFullBtn');
        if (fullBtn) {
          fullBtn.onclick = (ev) => {
            ev.stopPropagation();
            G.mode = 'full';
            G.view = null;
            G.boxKey = '';
            renderGraphView();
          };
        }
        const eBtn = document.getElementById('lfQEditBtn');
        if (eBtn) {
          eBtn.onclick = (ev) => {
            ev.stopPropagation();
            const targetId = G.mode === 'mm' ? (G.sel || G.center) : G.sel;
            if (targetId && BY[targetId]) openAccountDrawer(targetId, 'rel');
          };
        }
      }
    }

    // 2. Touch pan & pinch-zoom on #g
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
          applySvgView(svg);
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
        G.view.x = touchState.v.x + (touchState.v.w - nw) * px;
        G.view.y = touchState.v.y + (touchState.v.h - nh) * py;
        G.view.w = nw;
        G.view.h = nh;
        applySvgView(svg);
      }
    }, { passive: false });

    svg.addEventListener('touchend', (e) => {
      if (e.touches.length === 0) {
        touchState = null;
        setTimeout(() => { G.moved = false; }, 60);
      }
    });
  }

  injectQuickFocusCss();
  const _origRenderGraphViewIo = renderGraphView;
  renderGraphView = function () {
    _origRenderGraphViewIo();
    enhanceGraphTouchAndQuickBar();
  };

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
    if (!window.__LIFELINE_LOCAL_SYNC__) return;
    const poll = async (initial = false) => {
      if (!initial && (document.visibilityState !== 'visible' || _localSync.busy || _localSync.conflicted || DATA !== 'mine' && !(DATA === 'snapshot' && _localSync.readOnly))) return;
      try {
        const response = await fetch('/api/profile', { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (_localSync.busy || !isLifelineProfile(data.profile) || (!initial && data.signature === _localSync.signature)) return;
        _localSync.enabled = true;
        _localSync.file = data.file;
        _localSync.readOnly = ['masked', 'structure'].includes(data.profile.privacy);
        const badge = document.getElementById('lfPrivBadge');
        if (badge) badge.textContent = '🔄 本地联动中 · 自动同步';
        if (!initial && (document.querySelector('dialog[open]') || DATA !== 'mine' && !_localSync.readOnly)) {
          return;
        }
        _localSync.signature = data.signature;
        importLifelineJsonText(JSON.stringify(data.profile), { quietSync: true, toast: '已载入本地联动档案' });
      } catch { if (initial) showToast('读取本地联动档案失败'); }
    };
    await poll(true);
    setInterval(poll, 2500);
  }

  function openOnboarding() {
    const dlg = document.getElementById('dlgOnboarding');
    dlg.querySelector('#onboardStarter').onclick = () => {
      const starter = profileToInternalDS({ format: 'lifeline-profile/0.1', privacy: 'full', accounts: [], links: [], assets: [
        { id: 'main_email', kind: 'email', label: '主力邮箱' },
        { id: 'main_phone', kind: 'phone', label: '主力手机号' },
        { id: 'main_card', kind: 'card', label: '主力付款卡' },
      ] });
      dlg.close();
      applyImportedDS(starter, '已创建轻量起手档案');
    };
    dlg.querySelector('#onboardHeavy').onclick = () => { dlg.close(); useData('heavy'); };
    dlg.querySelector('#onboardImport').onclick = () => {
      dlg.close();
      openBackupDialog();
      document.getElementById('bkPasteInp').focus();
    };
    dlg.querySelector('#onboardNotes').onclick = () => { dlg.close(); openAddDialog('paste'); };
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
        .gd{max-width:760px;margin:0 auto;padding:8px 4px 90px;color:var(--ink29)}
        .gd h2{font-size:13px;font-weight:600;color:var(--sub29);margin:32px 0 10px 6px;letter-spacing:.02em}
        .gd-eyebrow{display:inline-block;font-size:12px;font-weight:600;color:var(--blue29);background:rgba(10,132,255,.12);border-radius:999px;padding:3px 10px}
        .gd h1{font-size:32px;line-height:38px;font-weight:700;letter-spacing:-.02em;margin:10px 0}
        .gd-lead{font-size:16px;line-height:26px;color:var(--sub29);margin:0 0 14px}
        .gd-trust{display:flex;gap:8px;flex-wrap:wrap}
        .gd-trust span{font-size:12.5px;font-weight:600;color:#1f8a3b;background:rgba(52,199,89,.14);border-radius:999px;padding:4px 10px}
        .gd-toc{display:flex;gap:8px;overflow-x:auto;margin:16px 0 0;padding-bottom:4px;scrollbar-width:none}
        .gd-toc button{flex:none;border:0;border-radius:999px;padding:7px 14px;font-size:13.5px;font-weight:600;color:var(--ink29);background:rgba(120,120,128,.12);cursor:pointer}
        .gd-prog{display:flex;align-items:center;gap:10px;margin:26px 6px 10px;font-size:13px;font-weight:600;color:var(--sub29)}
        .gd-prog-bar{flex:1;height:6px;border-radius:3px;background:rgba(120,120,128,.18);overflow:hidden}
        .gd-prog-bar i{display:block;height:100%;background:var(--green29);border-radius:3px;transition:width .3s}
        .gd-step{display:grid;grid-template-columns:34px 1fr auto;gap:12px;align-items:center;padding:16px;border-radius:22px;margin-bottom:10px}
        .gd-num{width:34px;height:34px;border-radius:50%;display:grid;place-items:center;font-weight:700;background:var(--blue29);color:#fff}
        .gd-step.done .gd-num{background:var(--green29)}
        .gd-step-t{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
        .gd-step-t b{font-size:16.5px}
        .gd-time{font-size:11.5px;color:var(--sub29);background:rgba(120,120,128,.14);border-radius:6px;padding:1px 7px}
        .gd-step p{margin:6px 0 0;font-size:14px;line-height:22px;color:var(--sub29)}
        .gd-go{height:36px;white-space:nowrap}
        .gd-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        .gd-card{border-radius:20px;padding:16px}
        .gd-card h3{margin:0 0 8px;font-size:15px}
        .gd-card ul{margin:0;padding-left:18px;font-size:13.5px;line-height:22px;color:var(--sub29)}
        .gd-card.yes h3{color:#1f8a3b}.gd-card.no h3{color:var(--red29)}
        .gd-box{border-radius:22px;padding:16px 18px}
        .gd-box p{margin:0 0 10px;font-size:14px;line-height:23px;color:var(--sub29)}
        .gd-lgs{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px;margin:12px 0}
        .gd-lg{display:flex;gap:10px;align-items:flex-start;font-size:13px;line-height:19px}
        .gd-lg i{flex:none;width:30px;margin-top:9px;height:0}
        .gd-lg b{display:block;font-size:13.5px}.gd-lg span{color:var(--sub29)}
        .gd-rcp{border-radius:18px;margin-bottom:10px;overflow:hidden}
        .gd-rcp summary{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 16px;cursor:pointer;list-style:none;font-size:15px}
        .gd-rcp summary::-webkit-details-marker{display:none}
        .gd-rcp .chev29{transition:transform .2s}.gd-rcp[open] .chev29{transform:rotate(90deg)}
        .gd-rcp-b{padding:0 16px 16px}
        .gd-rcp-b ol{margin:0 0 10px;padding-left:20px;font-size:14px;line-height:24px;color:var(--sub29)}
        .gd-rcp-b li{margin-bottom:4px}.gd-rcp-b li b{color:var(--ink29)}
        .gd-note{margin:0 0 10px;font-size:13px;line-height:20px;color:var(--orange29)}
        .gd code{font-size:12.5px;background:rgba(120,120,128,.14);border-radius:5px;padding:1px 5px}
        .gd-sub{font-size:12px;color:var(--sub29);margin:14px 6px 8px;font-weight:600}
        @media (max-width:560px){
          .gd h1{font-size:27px;line-height:33px}
          .gd-step{grid-template-columns:34px 1fr}
          .gd-step .gd-go{grid-column:1 / -1;width:100%}
          .gd-two,.gd-lgs{grid-template-columns:1fr}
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
      const exampleName = DATA === 'light' ? '小林' : '阿杰';
      const done = { drill: !!g.drill, build: hasMine, backup: !!g.exported };
      const doneCnt = Object.values(done).filter(Boolean).length;

      const step = (n, key, title, time, body, goKey, goText) => `
        <div class="gd-step lg ${done[key] ? 'done' : ''}">
          <div class="gd-num">${done[key] ? ic29('check', 18) : n}</div>
          <div><div class="gd-step-t"><b>${title}</b><span class="gd-time">${time}</span></div><p>${body}</p></div>
          <button type="button" class="btn29 gd-go" data-go="${goKey}">${goText}</button>
        </div>`;
      const lgd = (color, dashed, name, desc) => `<div class="gd-lg"><i style="border-top:3px ${dashed ? 'dashed' : 'solid'} ${color}"></i><div><b>${name}</b><span>${desc}</span></div></div>`;
      const rcp = (title, steps, go, goText, note) => `
        <details class="gd-rcp lg"><summary><b>${title}</b><i class="chev29">›</i></summary>
          <div class="gd-rcp-b"><ol>${steps.map((s) => `<li>${s}</li>`).join('')}</ol>
          ${note ? `<p class="gd-note">${note}</p>` : ''}
          ${go ? `<button type="button" class="btn29" data-go="${go}">${goText}</button>` : ''}</div>
        </details>`;
      const faq = (q, a) => `<details class="gd-rcp lg"><summary><b>${q}</b><i class="chev29">›</i></summary><div class="gd-rcp-b"><p style="margin:0;font-size:14px;line-height:23px;color:var(--sub29)">${a}</p></div></details>`;

      root.innerHTML = `<div class="gd">
        <span class="gd-eyebrow">新手指南 · 全程约 3 分钟</span>
        <h1>先搞清楚：谁绑着谁</h1>
        <p class="gd-lead">手机号停用、主邮箱被封、换银行卡之前，你知道会连带挂掉几个号吗？生命线把你的账号、手机号、邮箱、银行卡画成一张图，<b>提前标出「断了就进不去」的死穴</b>，并告诉你出事该怎么救。</p>
        <div class="gd-trust"><span>不存密码</span><span>不用注册登录</span><span>数据只在你自己的设备上</span></div>
        <nav class="gd-toc">
          <button type="button" data-toc="gd-steps">新手 3 步</button>
          <button type="button" data-toc="gd-read">读懂这张图</button>
          <button type="button" data-toc="gd-how">遇到情况怎么办</button>
          <button type="button" data-toc="gd-safe">数据与安全</button>
          <button type="button" data-toc="gd-fb">反馈</button>
        </nav>

        <div class="gd-prog" id="gd-steps"><span>新手 3 步 · 已完成 ${doneCnt}/3</span><div class="gd-prog-bar"><i style="width:${Math.round(doneCnt / 3 * 100)}%"></i></div></div>
        ${step(1, 'drill', '先看一次「多米诺倒塌」', '约 30 秒',
          `示例「${exampleName}」有 ${guideDS.accs.length} 个号。模拟「${esc(target?.name || '主力手机号')}」停用，会影响 ${affected} 个号。`,
          'drill', '去演练 →')}
        ${step(2, 'build', '建出你自己的第一张图', '约 1 分钟',
          '不用从零手打。三种方式任选：<b>点选常用软件</b>（两步建档）、<b>导入浏览器密码表</b>（只读网址和用户名，密码列读取瞬间丢弃）、<b>粘贴备忘录</b>（每行一条）。使用侧栏的档案下拉框切换，手机上它在页面顶部。',
          'add', '开始录入 →')}
        ${step(3, 'backup', '存一份备份', '约 30 秒',
          '你的数据只在这台设备的浏览器里，清缓存或换手机就没了。点「⇅ 备份」（手机点顶部右侧「⋯」）→ 导出全量，存一份 <code>.lifeline.json</code> 到自己的网盘，换设备时导入即可还原。',
          'backup', '去导出 →')}

        <h2>它能帮你什么 · 不会做什么</h2>
        <div class="gd-two">
          <div class="gd-card lg yes"><h3>能帮你</h3><ul>
            <li>看清谁绑着谁，找出「只有一条登录路」的号</li>
            <li>模拟手机号 / 邮箱 / 卡 / 号被封后的连锁影响</li>
            <li>按 20 个平台、948 条带出处的规则给建议</li>
            <li>换绑前生成不漏项的清单</li>
          </ul></div>
          <div class="gd-card lg no"><h3>不会做</h3><ul>
            <li>不存密码、完整卡号、完整手机号</li>
            <li>不替你登录或操作任何账号</li>
            <li>不上传、不收集任何数据</li>
            <li>规则可能过期：每条标了证据等级，查不准的会直说「说不准」</li>
          </ul></div>
        </div>

        <h2 id="gd-read">读懂这张图</h2>
        <div class="gd-box lg">
          <p><b>最关键的一个概念：退路。</b>一个号能靠几条路登录、丢了能靠什么找回，就是它的退路。<b>只有一条登录路、又没登记找回方式 = 没退路</b>，图上显示为红线——这就是要优先补的死穴。补法：打开这个号，加一个备用邮箱或备用码。</p>
          <div class="gd-lgs">
            ${lgd('#ff3b30', false, '红线 · 没退路', '这条路断了，这个号就进不去')}
            ${lgd('#0071e3', false, '蓝线 · 登录', '用邮箱 / 手机号登录')}
            ${lgd('#5856d6', false, '紫线 · 用主号登录', '例如「用 Google 登录」')}
            ${lgd('#64748b', true, '虚线 · 找回', '备用邮箱 / 恢复码')}
            ${lgd('#0e7490', false, '青线 · 扣款', '哪张卡在给它付钱')}
            ${lgd('#15803d', false, '绿线 · 梯子', '它常用的网络节点')}
          </div>
          <p style="margin:0"><b>怎么操作：</b>点一下节点＝选中，右侧显示「靠谁登录 / 出事找回 / 谁靠着它」；再点「聚焦」（或连点两下）＝只看这个号的上下游；两指捏合缩放、单指拖动平移。</p>
        </div>

        <h2 id="gd-how">遇到这些情况怎么办（点开看步骤）</h2>
        ${rcp('我要换手机号 / 换银行卡 / 换邮箱，怎么不漏改？', [
          '点底部「<b>假如出事</b>」，顶部切到「<b>换绑清单</b>」',
          '选中要换掉的那一项（手机号、卡或邮箱）',
          '按清单从上到下，逐个去对应平台改绑；标为<b>高优先</b>的（登录入口、两步验证）先改',
          '全部改完，回到关系图确认没有新的红线'
        ], 'drill', '去换绑清单 →')}
        ${rcp('某个号 / 手机号真的出事了，先做什么？', [
          '进「<b>假如出事</b>」，选「出了什么事」（号被封了 / 手机号没了 / 卡不能用了…）再选是哪一个',
          '看分组：<b>红＝进不去</b>、<b>橙＝能救回</b>、黄＝只受点影响、绿＝没事',
          '点任一受影响的号，右侧「怎么办」给出下一步；有平台专属流程的会出现「登不进去怎么办」',
          '想先查平台规矩（封后能否重注册、申诉入口）：去「<b>查平台</b>」点对应平台'
        ], 'kb', '去查平台 →')}
        ${rcp('我已经有一堆账号，怎么批量导入、不想一个个填？', [
          '点「录入」→ 选「<b>导入密码表</b>」：在 Chrome / Edge 的密码管理器里导出 CSV，选择该文件',
          '页面只读取<b>网址和用户名</b>，密码列在读取瞬间丢弃，不会写入本地；勾选要导入的站点后确认',
          '或选「<b>粘贴笔记</b>」：每行写一条，如 <code>ChatGPT demo@example.com</code>，自动识别平台和邮箱'
        ], 'add', '去录入 →', '导出的 CSV 含明文密码：只在本机使用，导入完就删除这个文件。')}
        ${rcp('想让 AI 帮我建图 / 排雷（手机、网页聊天或电脑 Agent）', [
          '建新图时，复制建图提示词，再把备忘录贴给 AI。改旧图时，给 AI 脱敏档案并请它返回增量补丁。',
          '把 AI 返回的 JSON 粘贴到备份弹窗并解析。补丁会列出新增、修改和删除条目，确认后才应用。',
          '<b>电脑 Agent（Antigravity / Codex / Claude Code）</b>：把仓库里的 <code>skill/</code> 装成技能，对它说「用 lifeline 帮我…」；想边聊边看图，在仓库目录运行 <code>node engine/serve.mjs</code>，改完文件页面自动刷新'
        ], 'copyprompt', '复制 AI 一键建图提示词', '给云端 AI 一律用「脱敏」档，不要贴全量档案。')}
        ${rcp('把它装到手机桌面，断网也能应急查', [
          '<b>iPhone（Safari）</b>：点底部分享按钮 → 「添加到主屏幕」',
          '<b>安卓（Chrome）</b>：右上角菜单 → 「安装应用」或「添加到主屏幕」',
          '之后从桌面图标打开即可，无网络也能查看你上次保存的图'
        ])}
        ${rcp('想发帖求助，又怕泄露账号信息', [
          '点「⇅ 备份」，选「<b>导出纯拓扑</b>」（标签和尾号全部抹掉，只剩平台与连线结构）',
          '或点「<b>复制脱敏直达链接</b>」，别人点开链接就能看到你的结构图（数据在链接里，不经过任何服务器）'
        ], 'backup', '去导出 →')}
        ${rcp('换手机 / 换电脑，怎么把数据带过去？', [
          '旧设备：「⇅ 备份」→「导出全量」，把文件存进自己的网盘',
          '新设备：打开同一个网址 → 「⇅ 备份」弹窗里「导入 .lifeline.json」，或直接把文件拖进页面',
          '这个网站不会自动同步，两台设备各存各的，靠这份文件接力'
        ], 'backup', '打开导入导出 →')}

        <h2 id="gd-safe">数据与安全</h2>
        ${faq('我的数据会被上传吗？', '不会。本站是纯静态网页，没有服务器和数据库；你的数据只保存在当前浏览器本地。作者看不到、也没法收集。')}
        ${faq('清浏览器缓存、换手机会丢数据吗？', '会。数据只在这台设备的浏览器里，所以请做完「新手第 3 步」，把备份存进自己的网盘。')}
        ${faq('手机和电脑会自动同步吗？', '不会。两端各存各的，靠导出 / 导入 <code>.lifeline.json</code> 接力。电脑上有 AI Agent 时可用 <code>node engine/serve.mjs</code> 与本地文件自动双向同步。')}
        ${faq('需要在里面填密码吗？', '不需要，也请不要填。工具只需要「谁绑着谁」；备注栏里也别写密码、完整卡号或验证码。备份文件和账号标识放进网盘时，请给网盘开启二次验证。')}
        ${faq('「全量 / 脱敏 / 纯拓扑」三档导出怎么选？', '<b>全量</b>：含你的备注，只存自己的网盘。<b>脱敏</b>：邮箱打码、手机号和卡只留后 4 位、清空备注，适合给 AI。<b>纯拓扑</b>：连账号名都抹掉，只留平台与连线，适合发帖求助。')}
        ${faq('里面的平台规则靠谱吗？', '每条规则都标了出处和证据等级（官方写明 / 社区实测 / 传言）；查不到的会如实写「说不准」。平台规矩会变，发现过期请到下方反馈。')}

        <h2 id="gd-fb">反馈与开源</h2>
        <div class="list29 lg">
          <a class="row29 tap" href="https://github.com/RenEleanore/lifeline/issues/new?title=%5BBug%5D%20" target="_blank" rel="noopener" style="text-decoration:none"><div class="row29-b"><b>反馈页面 Bug 或体验建议</b><span>在 GitHub 提交问题或想法（需要 GitHub 账号）</span></div><i class="chev29">›</i></a>
          <a class="row29 tap" href="https://github.com/RenEleanore/lifeline/issues/new?title=%5B%E8%A7%84%E5%88%99%E7%BA%A0%E9%94%99%5D%20" target="_blank" rel="noopener" style="text-decoration:none"><div class="row29-b"><b>纠错平台风控规则</b><span>发现某平台规则已变？附上出处链接，一起完善知识库</span></div><i class="chev29">›</i></a>
          <a class="row29 tap" href="https://github.com/RenEleanore/lifeline" target="_blank" rel="noopener" style="text-decoration:none"><div class="row29-b"><b>开源仓库与 AI Skill</b><span>RenEleanore/lifeline：规则库、推演引擎、SKILL.md</span></div><i class="chev29">›</i></a>
        </div>

        <details class="more29d" style="margin-top:22px">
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
        if (t === 'add') { if (typeof openAddDialog === 'function') openAddDialog(); }
        else if (t === 'backup') openBackupDialog();
        else if (t === 'copyprompt') copyText(AI_MAP_PROMPT, '已复制 AI 一键建图提示词');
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
    if (!/#tab=\w+/.test(location.hash)) switchMainTab('graph');
    if (window.__LIFELINE_LOCAL_SYNC__) startLocalSyncIfAvailable();
    else if (!hasMineAny() && !sessionStorage.getItem('lf27.onboarding')) {
      sessionStorage.setItem('lf27.onboarding', '1');
      openOnboarding();
    }
  }

  if (window.__LF_V27__) {
    Object.assign(window.__LF_V27__, {
      isLifelineProfile,
      profileToInternalDS,
      internalDSToProfile,
      importLifelineJsonText,
      encodeProfileBase64Url, decodeProfileBase64Url,
    });
  }
