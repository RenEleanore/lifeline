function openAtlas(platform) {
  const utcDate = new Date().toISOString().slice(0,10);
  const catalog = window.LIFELINE_ATLAS;
  const tasks = atlasTasks(catalog, DG(), window.LIFELINE_KB_MANIFEST.version);
  const selected = platform && tasks.find(t => t.factId.startsWith(platform + '.'));
  if (selected) return showTask(selected);
  sheet29(`<h3>核实平台规则</h3>
    <p class="mute29">随应用离线分发 · ${esc(tasks[0]?.baseRevision || window.LIFELINE_KB_MANIFEST.version)}。可自行查阅，也可交给独立助理，不会自动联网或发送档案。</p>
    ${platform ? '<button class="btn sm" id="atlasFacts">查看该平台历史资料与出处</button><p class="mute29">此平台尚未开放贡献。</p>' : ''}
    ${tasks.length ? '' : '<p>当前没有待核实的问题。仍可在平台页查看历史资料和出处。</p>'}
    <div class="list29 lg">${tasks.map((t,i) => `<button class="row29 tap" data-atlas="${i}">
    ${kbIcon(t.factId.split('.')[0], 32)}<div class="row29-b"><b>${esc(t.platform)}</b><span>${esc(t.question)}</span></div><i class="chev29">›</i></button>`).join('')}</div>`, body => {
    body.querySelectorAll('[data-atlas]').forEach(b => b.onclick = () => showTask(tasks[b.dataset.atlas]));
    if (platform) body.querySelector('#atlasFacts').onclick = () => openFacts29('历史资料 · 需复核', DG()[platform].facts);
  });

  function showTask(t) {
    const f = DG()[t.factId.split('.')[0]].facts.find(x => x.id === t.factId);
    const prompt = atlasPrompt(t, utcDate);
    const receipts = catalog.receipts.filter(r => r.factId === t.factId);
    const choices = Object.entries(atlasAnswers).map(([v, label]) =>
      `<option value="${v}" ${v === 'unknown' ? 'selected' : ''}>${label}</option>`).join('');
    const latest = receipts.at(-1);
    const fresh = latest && latest.key.startsWith(t.baseRevision + '|') &&
      Date.parse(utcDate) - Date.parse(latest.observedOn) < 30 * 86400000;
    sheet29(`<h3>${esc(t.platform)} · ${esc(t.question)}</h3>
      <div style="display:grid;gap:12px;overflow-wrap:anywhere">
      <div>① ${esc(t.scope)}<br>② ${esc(t.exception)}</div>
      <div class="mute29">涉及账号安全 · ${f.withdrawn ? '已撤回' : f.disputed || f.conflict ? '有争议' : ruleEvidence(DG()[t.factId.split('.')[0]], f) === 'unknown' ? '待核实' : '参考资料'} · ${esc(t.baseRevision)}<br>${esc(t.factId)} · 来源记录 ${esc(f.sources[0].date || '日期未知')}</div>
      <a href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">查看登记原文 ↗ ${esc(new URL(t.url).hostname)}</a>
      ${latest ? `<div class="gd-box lg"><b>${latest.status === 'AI线索' ? 'AI 查到的线索 · 尚未人工确认' : esc(latest.status)}</b><br>${['参考','AI线索'].includes(latest.status) && fresh && !f.withdrawn && !f.disputed && !f.conflict ? esc(latest.reason) : '请重新核实，保留旧入口。'}
        <p class="mute29">查阅于 ${esc(latest.observedOn)} · 操作前请核对原文。此信息不会改变个人推演。</p>
        ${Number.isSafeInteger(latest.issues?.[0]) ? `<a href="https://github.com/RenEleanore/lifeline/issues/${latest.issues[0]}" target="_blank" rel="noopener noreferrer">查看原提案 ↗</a>` : ''}</div>` : ''}
      <details><summary>历史线索与处理记录</summary><p>${f.withdrawn ? '已撤回，不再展示旧结论。' : esc(f.a)}</p>
      ${receipts.map(r => `<p>${esc(r.version)} · ${esc(r.status)} · ${esc(r.reason)}</p>`).join('') || '暂无公开处理记录'}</details>
      <button class="btn" id="atlasTask">复制给任意助手</button>
      <div class="mute29">不用装技能。粘贴到全新的只读对话，允许它只查这篇原文。拿到答案后，也可以只看不提交。</div>
      <details><summary>查看任务原文</summary><textarea readonly rows="6" aria-label="公开任务" style="width:100%">${esc(prompt)}</textarea></details>
      <details><summary>自己核查，不用 AI</summary>
        <div style="display:grid;gap:8px;margin-top:8px">
          <label>① ${esc(t.scope)} <select id="atlasScope">${choices}</select></label>
          <label>② ${esc(t.exception)} <select id="atlasExcept">${choices}</select></label>
          <label>查阅日期 (UTC) <input type="date" id="atlasDate" value="${utcDate}" max="${utcDate}"></label>
          <button class="btn" id="atlasFill">填入下方预览区</button>
        </div></details>
      <label for="atlasInput">粘贴助手的完整回复，在本机检查</label>
      <textarea maxlength="4096" id="atlasInput" rows="4" spellcheck="false" style="width:100%" placeholder="只粘贴这道公开问题的回答，不要包含个人信息"></textarea>
      <button class="btn blue" id="atlasCheck">检查并预览</button>
      <div id="atlasResult" role="status"></div>
      <button class="lnk29" id="atlasBack">全部公开问题</button></div>`, body => {
      const get = id => body.querySelector('#' + id);
      const out = get('atlasResult'), input = get('atlasInput');
      get('atlasBack').onclick = () => openAtlas();
      get('atlasTask').onclick = async () => {
        try { await navigator.clipboard.writeText(prompt); showToast('已复制，请粘贴到新的只读对话'); }
        catch { body.querySelectorAll('details')[1].open = true; body.querySelector('textarea').select(); }
      };
      input.oninput = () => {
        out.replaceChildren();
        if (input.value.trim()) get('atlasCheck').click();
      };
      for (const id of ['atlasDate','atlasScope','atlasExcept']) get(id).onchange = () => {
        out.replaceChildren();
        input.value = '';
      };
      get('atlasFill').onclick = () => {
        input.value = JSON.stringify({ ...atlasTemplate(t, get('atlasDate').value),
          claim: get('atlasScope').value, exceptionClaim: get('atlasExcept').value }, null, 2);
        input.oninput();
        input.focus();
      };
      get('atlasCheck').onclick = () => {
        out.textContent = '没有找到核查结果，请复制包含代码块的完整回复。';
        let raw;
        try { raw = JSON.parse(extractJsonText(input.value)); } catch { return; }
        let p;
        try { p = checkAtlas(raw, [t], utcDate); } catch (e) { out.textContent = e.message; return; }
        preview(out, t, p);
      };
    });
  }
  function preview(out, t, p) {
    out.innerHTML = `<p>${esc(atlasReview(p, utcDate))}</p>
      <p>${esc(t.scope)} · ${atlasAnswers[p.claim]}<br>${esc(t.exception)} · ${atlasAnswers[p.exceptionClaim]}</p>
      <details><summary>查看将公开的全部字段</summary><pre style="white-space:pre-wrap;word-break:break-all">${esc(JSON.stringify(p, null, 2))}</pre></details>
      <p class="mute29">勾选后可打开 GitHub 预填公开提案，最后由你提交。账号身份和历史公开可见。也可只下载文件。</p>
      <label><input type="checkbox"> 我已核对，愿意分享这份公开提案</label>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px">
        <button class="btn blue" id="atlasSend" disabled>去 GitHub 提交 ↗</button>
        <button class="btn" id="atlasDownload" disabled>下载提案</button>
      </div>`;
    out.querySelector('input').onchange = e => out.querySelectorAll('button').forEach(b => b.disabled = !e.target.checked);
    out.querySelector('#atlasSend').onclick = () => {
      const url = new URL('https://github.com/RenEleanore/lifeline/issues/new');
      url.searchParams.set('title', '[Atlas] ' + t.factId);
      url.searchParams.set('body', JSON.stringify(p, null, 2));
      window.open(url.href, '_blank', 'noopener,noreferrer');
    };
    out.querySelector('#atlasDownload').onclick = () => downloadJsonFile(p, t.factId + '.atlas.json');
    out.scrollIntoView({ block: 'nearest' });
  }
}
