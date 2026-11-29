import type { AppState, InferenceMode, RiskClause, SampleDocument, Workbench, WorkbenchActions } from '../core/types';
import './main.css';
import { highlighted, wordDiff } from './proof';

type Pane = 'source' | 'risks' | 'redline';
const panes: Pane[] = ['source', 'risks', 'redline'];
const titles = { source: 'Document source', risks: 'Clause review', redline: 'Redline inspector' };
const names = { source: 'Source', risks: 'Clauses', redline: 'Redline' };
const modes: Record<InferenceMode, string> = { only_on_device: 'On-device only', prefer_on_device: 'Prefer on-device', only_in_cloud: 'Cloud only' };
const routeLabels = { 'local-rules': 'Local rules', 'on-device': 'On-device model', cloud: 'Cloud model' };
const svgPaths = {
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  export: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  source: 'M5 3h10l4 4v14H5z M14 3v5h5 M8 12h8 M8 16h6',
  risks: 'M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1',
  redline: 'm4 17-1 4 4-1L19 8l-3-3zm10-10 3 3M11 21h10',
  shield: 'M12 2 4 5v6c0 5 4 8 8 11 4-3 8-6 8-11V5z M8 11l3 3 5-6',
  link: 'm9 15 6-6 M10 6l2-2a5 5 0 0 1 7 7l-2 2 M14 18l-2 2a5 5 0 0 1-7-7l2-2',
  arrow: 'M4 12h15m-6-6 6 6-6 6', down: 'm6 9 6 6 6-6', check: 'm4 12 5 5L20 6',
  lock: 'M6 10h12v11H6z M8 10V7a4 4 0 0 1 8 0v3', cloud: 'M6 18a5 5 0 0 1-1-10 7 7 0 0 1 13-1 5.5 5.5 0 0 1 0 11z',
};
function icon(name: keyof typeof svgPaths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true');
  const path = document.createElementNS(svg.namespaceURI,'path'); path.setAttribute('d',svgPaths[name]);
  svg.append(path); return svg;
}
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', value = '') {
  const node = document.createElement(tag); node.className = cls; node.textContent = value; return node;
}
function btn(label: string, fn: () => void, cls = 'btn') {
  const node = el('button', cls, label); node.type = 'button'; node.onclick = fn; return node;
}
function accessible<T extends HTMLElement>(node: T, name: string) { node.setAttribute('aria-label', name); return node; }
function stat(label: string, value: string) {
  const n = el('div','metric'); n.append(el('span','micro',label),el('strong','metric-value',value)); return n;
}
function severity(c: RiskClause) { return el('span','severity ' + c.severity, c.severity); }
function formatMs(ms: number) { return ms < 1000 ? ms.toFixed(ms < 10 ? 1 : 0) + ' ms' : (ms/1000).toFixed(2) + ' s'; }
function sampleName(title: string) { return title.replace(/\.(txt|md|pdf)$/i,''); }

export function createWorkbench(root: HTMLElement, actions: WorkbenchActions, samples: SampleDocument[]): Workbench {
  let state: AppState;
  let active: Pane = 'source', editing = false, wireOpen = false, exportOpen = false, anonymized = true;
  let pendingHybrid: AppState['shield'] = null;
  let lastSource: string | undefined, lastSelection: string | null = null;
  let draft = '';
  let peek: HTMLElement | null = null;
  let dragDepth = 0;
  const removePeek = () => { peek?.remove(); peek = null; };
  function showPeek(node: HTMLElement, value: string) {
    removePeek();
    peek = el('div','peek',value); peek.setAttribute('role','tooltip'); document.body.append(peek);
    const r = node.getBoundingClientRect();
    peek.style.left = Math.max(8, Math.min(r.left,innerWidth - peek.offsetWidth - 8)) + 'px';
    peek.style.top = (r.top > peek.offsetHeight+10 ? r.top - peek.offsetHeight - 6 : r.bottom + 6) + 'px';
  }
  function switchPane(p: Pane) {
    active = p; root.dataset.pane = active;
    root.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === p)));
  }
  function editor() {
    const box = el('div','editor');
    const input = accessible(el('textarea'),'Document text'); input.value = draft; input.oninput = () => { draft = input.value; };
    input.placeholder = 'Paste document text here…'; input.spellcheck = false;
    const row = el('div','editor-actions');
    row.append(btn('Cancel', () => { editing = false; render(state); }), btn('Apply & review', () => {
      editing = false; actions.onSource(input.value); actions.onAnalyze(); render(state);
    },'btn primary')); box.append(input,row); return box;
  }
  function sourceContent() {
    const frag = document.createDocumentFragment();
    const bar = el('div','source-tools');
    const seg = el('div','segment');
    for (const masked of [true,false]) {
      const n = btn(masked ? 'Masked' : 'Original', () => actions.onMasked(masked), state.masked === masked ? 'selected' : '');
      n.setAttribute('aria-pressed',String(state.masked === masked)); seg.append(n);
    }
    const edit = btn('Edit text', () => { draft = state.source; editing = true; render(state); root.querySelector('textarea')?.focus(); }, 'text-btn');
    bar.append(seg,edit); frag.append(bar);
    if (editing) { frag.append(editor()); return frag; }
    const paper = el('article','document'); paper.dataset.testid = 'document';
    const sample = samples.find(s => s.id === state.sampleId);
    const meta = el('p','micro doc-label'); meta.append(icon('source'), document.createTextNode(sample ? 'Sample document' : 'Imported text'));
    paper.append(meta,el('h3','document-title',sampleName(state.title) || 'Untitled document'));
    if (sample?.subtitle) paper.append(el('p','subtitle',sample.subtitle));
    const prose = el('div','prose');
    const shield = state.shield;
    if (!shield || shield.original !== state.source) {
      prose.textContent = state.masked ? (state.source ? 'Run the local shield to display masked text.' : 'Import a document or paste text to begin.') : state.source;
    } else {
      let cursor = 0;
      const passage=(text:string)=>{for(const part of text.split(/(^\d{2} \/ [^\n]+)/gm))prose.append(/^\d{2} \/ /.test(part)?el('strong','folio-heading',part):document.createTextNode(part));};
      for (const { entity, span } of shield.entities.flatMap(entity => entity.spans.map(span => ({ entity, span }))).sort((a,b) => a.span.start - b.span.start)) {
        if (span.start < cursor) continue;
        passage(state.source.slice(cursor,span.start));
        const token = btn(state.masked ? entity.token : entity.value, () => showPeek(token, state.masked ? entity.value : entity.token), 'token');
        token.prepend(icon('lock'));token.dataset.kind=entity.token.split('_')[0]?.slice(1).toLowerCase() || '';
        token.setAttribute('aria-label', (state.masked ? entity.token : entity.value) + ', show local counterpart');
        token.onmouseenter = token.onfocus = () => showPeek(token,state.masked ? entity.value : entity.token);
        token.onmouseleave = token.onblur = removePeek;
        prose.append(token); cursor = span.end;
      }
      passage(state.source.slice(cursor));
    }
    paper.append(prose); frag.append(paper);
    const note = el('div','pane-note'); note.append(icon('lock'),document.createTextNode('Reveal a token here. Its lookup table stays in this tab.'));
    const protect = btn('Protect selected text', () => {
      const selection = window.getSelection();
      if (selection?.anchorNode && selection.focusNode && prose.contains(selection.anchorNode) && prose.contains(selection.focusNode)) {
        const value = selection.toString().trim(); if (value) actions.onProtect(value);
      }
    }, 'text-btn');
    protect.onmousedown = e => e.preventDefault();
    note.append(protect); frag.append(note);
    for (const warning of shield?.warnings || []) frag.append(el('p','shield-hint',warning));
    return frag;
  }
  function riskContent() {
    const frag = document.createDocumentFragment(), audit = state.audit;
    if (!audit) { frag.append(el('p','empty','Run a local review to inspect clauses.')); return frag; }
    const summary = el('div','review-summary');
    summary.append(el('span','micro','Review summary'),el('p','',audit.summary)); frag.append(summary);
    const list = el('div','clauses');
    for (const c of audit.clauses) {
      const row = btn('',() => { actions.onSelectClause(c.id); switchPane('redline'); }, 'clause');
      row.dataset.clause = c.id; row.setAttribute('aria-pressed', String(c.id === state.selectedClause));
      const head = el('div','clause-head');
      head.append(severity(c),el('span','reference',c.reference)); row.append(head,el('strong','clause-title',c.title));
      const foot = el('div','clause-foot'); foot.append(el('span','category',state.acceptedIds.includes(c.id) ? 'Edit accepted' : c.category),icon('arrow')); row.append(foot);
      list.append(row);
    }
    if (!audit.clauses.length) list.append(el('p','empty','No matching clauses in this review.'));
    frag.append(list); return frag;
  }
  function redlineContent() {
    const frag = document.createDocumentFragment(), c = state.audit?.clauses.find(i => i.id === state.selectedClause);
    if (!c) { frag.append(el('p','empty','Select a reviewed clause to inspect its language.')); return frag; }
    const body = el('div','redline-body'), heading = el('div','clause-head');
    const rating = el('span','rating'); rating.append(severity(c),el('span','reference',(state.audit?.route === 'local-rules' ? 'Heuristic review priority ' : 'Model review priority ') + c.score + '/100'));
    heading.append(rating,el('span','reference',c.reference));
    body.append(heading,el('h3','redline-title',c.title),el('p','rationale',c.rationale));
    const diff = wordDiff(c.original,c.replacement);
    const existing = el('div','diff existing'); existing.append(el('span','micro','−   Current language'),diff.left);
    const proposal = el('div','diff proposal'); proposal.append(el('span','micro','+   Proposed language'),diff.right);
    body.append(existing,proposal);
    const accepted = state.acceptedIds.includes(c.id);
    const accept = btn(accepted ? 'Undo accepted redline' : 'Accept redline',() => actions.onAccept(c.id),'btn accept' + (accepted ? ' accepted' : ''));
    accept.dataset.testid = 'accept'; accept.prepend(icon('check')); accept.disabled = !c.replacement || c.original === c.replacement;
    body.append(accept); frag.append(body); return frag;
  }
  const web = location.protocol !== 'chrome-extension:';
  function verifiedPreview() {
    return [...state.wire].reverse().find(e => e.status === 'prepared' && !!e.payload && !e.piiMatches);
  }
  function canRunHybrid() {
    return state.firebase.cloudAllowed && !state.busy && !editing && !!state.shield &&
      state.shield.original === state.source && state.mode !== 'only_on_device' && !!verifiedPreview();
  }
  function inspectHybrid() {
    if (!canRunHybrid()) return;
    if (!state.offline && state.cloudReviewed) { actions.onCloudAudit(); return; }
    pendingHybrid = state.shield;
    wireOpen = true;
    render(state);
    const heading = root.querySelector<HTMLElement>('[data-testid="hybrid-preview-heading"]');
    heading?.focus({preventScroll:true});
    heading?.scrollIntoView({block:'start'});
  }
  function wirePanel() {
    const box = el('section','wire' + (wireOpen ? ' expanded' : ''));
    const total = state.wire.filter(e => e.status === 'sent').reduce((a,b) => a + b.bytes,0);
    const toggle = btn('',() => { wireOpen = !wireOpen; if (!wireOpen) pendingHybrid = null; render(state); },'wire-toggle');
    toggle.setAttribute('aria-expanded',String(wireOpen)); toggle.dataset.testid = 'wire-toggle';
    const label = el('span','wire-brand'); label.append(icon('link'),document.createTextNode('Wire inspector · outbound request'));
    const amount = el('span','wire-total',total + ' B confirmed sent'); const clean=[...state.wire].reverse().find(e=>e.payload && ['prepared','sent'].includes(e.status) && !e.piiMatches);
    if(clean){const seal=el('span','proof-seal','0 raw identifiers matched');seal.title='Known-identifier scan of the exact UTF-8 request body. Not a guarantee of anonymity.';seal.prepend(icon('shield'));toggle.append(label,seal,amount,icon('down'));}else toggle.append(label,amount,icon('down')); box.append(toggle);
    if (wireOpen) {
      const log = el('div','wire-log'); log.dataset.testid = 'wire-log';
      const preview = verifiedPreview();
      if (pendingHybrid && preview) {
        const review = el('div','hybrid-preview');
        const heading = el('h2','','Review the masked payload');
        heading.tabIndex = -1; heading.dataset.testid = 'hybrid-preview-heading';
        const help = el('p','',state.mode === 'only_in_cloud'
          ? 'This masked request will go to Gemini. Confirming turns off Airplane Mode if it is on.'
          : 'Firebase tries the on-device model first. If it is unavailable, this masked request can go to Gemini. Confirming turns off Airplane Mode if it is on.');
        const payload = highlighted(preview.payload); payload.classList.add('hybrid-payload');
        payload.tabIndex = 0; payload.setAttribute('aria-label','Exact masked model request');
        const confirm = btn('Confirm Masked Payload & Run Hybrid AI', () => {
          if (!canRunHybrid() || pendingHybrid !== state.shield) return;
          pendingHybrid = null;
          actions.onConfirmHybrid();
          root.querySelector<HTMLElement>('[role="status"]')?.focus({preventScroll:true});
        }, 'btn primary');
        confirm.disabled = !canRunHybrid(); confirm.dataset.testid = 'hybrid-confirm';
        const back = btn('Cancel', () => { pendingHybrid = null; render(state); root.querySelector<HTMLElement>('[data-testid="hybrid-inspect"]')?.focus(); });
        const controls = el('div','hybrid-confirm-actions'); controls.append(confirm,back);
        review.append(heading,help,payload,controls); log.append(review);
      }
      const metrics = el('div','wire-metrics');
      metrics.append(stat('Audit time',state.audit ? formatMs(state.audit.elapsedMs) : '—'),stat('Audit engine',state.audit?.model || '—'),stat('On-device model', state.shield?.nanoStatus === 'used' ? 'Used for masking' : state.nanoStatus));
      log.append(metrics);if(clean){const hash=el('p','fingerprint','Computing SHA-256…');log.append(hash);void crypto.subtle.digest('SHA-256',new TextEncoder().encode(clean.payload)).then(d=>hash.textContent='REQUEST FINGERPRINT   /   SHA-256   '+Array.from(new Uint8Array(d),v=>v.toString(16).padStart(2,'0')).join('')+'   /   '+clean.bytes+' bytes');}
      if (!state.wire.length) log.append(el('p','empty','No audit payload has been prepared or sent in this session.'));
      for (const e of [...state.wire].reverse()) {
        const event = el('details','wire-event'), summary = el('summary');
        summary.textContent = e.status.toUpperCase() + ' · ' + e.destination + ' · ' + e.bytes + ' B';
        event.append(summary,el('p','',e.detail),el('p','micro',e.piiMatches + ' known identifier matches'),highlighted(e.payload)); log.append(event);
      }
      const vault = el('details','wire-event'); vault.append(el('summary','','Local token vault · ' + (state.shield?.entities.length || 0) + ' identifiers'));
      const mappings = el('dl','mappings');
      for (const e of state.shield?.entities || []) mappings.append(el('dt','',e.token),el('dd','',e.value));
      vault.append(mappings); log.append(vault); box.append(log);
    }
    return box;
  }
  function render(next: AppState) {
    const sameSource = lastSource === next.source;
    const sameSelection = lastSelection === next.selectedClause;
    if (!sameSource) editing = false;
    if (pendingHybrid && (pendingHybrid !== next.shield || next.mode === 'only_on_device' || editing || next.busy)) pendingHybrid = null;
    state = next; lastSource = state.source; lastSelection = state.selectedClause;
    const previousFocus = root.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
    const focusKey = previousFocus?.dataset.focuskey;
    const oldPos = Array.from(root.querySelectorAll('.pane-scroll')).map(n => n.scrollTop);
    removePeek(); root.className = 'workbench'; root.dataset.pane = active;
    const header = el('header','masthead'), headInner = el('div','mast-inner');
    const brand = el('div','brand'); brand.append(el('i','brandmark'),document.createTextNode('VaultBrief'));
    const product = el('span','product','Document review'); const offline = btn('',() => actions.onOffline(!state.offline),'airplane');
    offline.setAttribute('role','switch'); offline.setAttribute('aria-checked',String(state.offline)); offline.setAttribute('aria-label','Airplane Mode');
    offline.append(el('span','switch'),document.createTextNode('Airplane mode'), el('strong','mono', state.offline ? 'ON' : 'OFF'));
    headInner.append(brand,product,offline);
    if (web) {
      const download = el('a','btn sidepanel-download','SidePanel .zip');
      download.href = '/VaultBrief-SidePanel.zip'; download.download = 'VaultBrief-SidePanel.zip';
      download.prepend(icon('export')); headInner.append(download);
    }
    header.append(headInner);
    const main = el('main','layout'), hero = el('div','hero');
    const intro = el('div','intro'); intro.append(el('p','eyebrow','Private document review   /   01'),el('h1','','Private review room'),el('p','deck','Inspect the clause. Keep the identities here.'));
    const file = el('input'); file.type = 'file'; file.accept = '.txt,.md,.pdf,text/plain,text/markdown,application/pdf'; file.hidden = true;
    file.onchange = () => { if (file.files?.[0]) actions.onImport(file.files[0]); };
    const commands = el('div','commands');
    const upload = btn('Import file',() => file.click()); upload.prepend(icon('upload'));
    const exp = btn('Export memo',() => { exportOpen = !exportOpen; render(state); },'btn dark'); exp.prepend(icon('export')); exp.setAttribute('aria-expanded',String(exportOpen));
    const expContainer = el('div','export-box'); expContainer.append(exp);
    if (exportOpen) {
      const menu = el('div','menu'); const privacy = el('label','privacy-check');
      const check = el('input'); check.type = 'checkbox'; check.checked = anonymized; check.onchange = () => { anonymized = check.checked; };
      privacy.append(check,document.createTextNode('Keep identifiers masked (off: restore locally)')); menu.append(privacy);
      for (const [fmt,label] of [['md','Markdown'],['html','HTML memo'],['pdf','Print / save PDF']] as const) {
        menu.append(btn(label,() => { exportOpen = false; render(state); actions.onExport(fmt,anonymized); },'menu-item'));
      }
      expContainer.append(menu);
    }
    commands.append(file,upload,expContainer); hero.append(intro,commands); main.append(hero);
    const control = el('div','control');
    const choose = el('label','sample-control'); choose.append(el('span','micro','Document'));
    const select = accessible(el('select'),'Choose document');
    if (!samples.some(s => s.id === state.sampleId)) select.add(new Option(state.title || 'Custom document',state.sampleId));
    for (const s of samples) select.add(new Option(s.title,s.id)); select.value = state.sampleId; select.onchange = () => actions.onSample(select.value);
    choose.append(select); control.append(choose);
    const telemetry = el('div','telemetry');
    telemetry.append(stat('Shield time',state.shield ? formatMs(state.shield.elapsedMs) : '—'),stat('Identifiers',state.shield ? String(state.shield.entities.length) : '—'),
      stat('Audit route', state.audit ? routeLabels[state.audit.route] : '—'));
    const run = btn('Run local review',actions.onAnalyze,'btn local-review'); run.prepend(icon('shield')); run.disabled = state.busy || !state.source;
    const auditActions = el('div','top-audit-actions'); auditActions.append(run);
    if (web && state.firebase.cloudAllowed) {
      const hybrid = btn('Inspect & Run Hybrid Audit',inspectHybrid,'btn primary hybrid-inspect');
      hybrid.prepend(icon('cloud')); hybrid.dataset.testid = 'hybrid-inspect'; hybrid.disabled = !canRunHybrid();
      auditActions.append(hybrid);
    }
    control.append(telemetry,auditActions); main.append(control);
    const tabs = el('nav','mobile-tabs'); tabs.setAttribute('aria-label','Workbench panes');
    for (const p of panes) { const b = btn(names[p],() => switchPane(p)); b.dataset.tab = p; b.setAttribute('aria-pressed',String(p === active)); tabs.append(b); }
    main.append(tabs);
    const grid = el('div','panes'); grid.setAttribute('aria-busy',String(state.busy));
    for (const p of panes) {
      const panel = el('section','pane pane-' + p);
      const head = el('div','pane-head'), h = el('h2','',titles[p]); h.prepend(icon(p)); head.append(h);
      if (p === 'risks' && state.audit) head.append(el('span','count',String(state.audit.clauses.length)));
      if (p === 'source') head.append(el('span','pane-info','IN MEMORY'));
      if (p === 'redline' && state.acceptedIds.length) head.append(el('span','pane-info',state.acceptedIds.length + ' accepted'));
      const scroll = el('div','pane-scroll'); scroll.append(p === 'source' ? sourceContent() : p === 'risks' ? riskContent() : redlineContent());
      panel.append(head,scroll); grid.append(panel);
    }
    main.append(grid,wirePanel());
    const footer = el('div','audit-settings');
    const connection = el('span','runtime'); connection.append(el('i',state.offline ? 'indicator' : 'indicator online'),document.createTextNode(state.offline ? 'Airplane mode · local processing' : state.firebase.cloudAllowed && state.firebase.configured ? 'Cloud audit available' : 'Local demo · cloud unavailable'));
    const mode = accessible(el('select'),'Inference mode');
    for (const [id,label] of Object.entries(modes)) mode.add(new Option(label,id)); mode.value = state.mode; mode.onchange = () => actions.onMode(mode.value as InferenceMode);
    const consent = el('label','review-consent');
    const reviewed = el('input'); reviewed.type = 'checkbox'; reviewed.checked = state.cloudReviewed;
    reviewed.disabled = state.busy || !state.shield; reviewed.onchange = () => actions.onCloudReviewed(reviewed.checked);
    consent.append(reviewed,document.createTextNode('I reviewed the masked text'));
    const cloud = btn('Run hybrid audit',actions.onCloudAudit,'btn'); cloud.prepend(icon('cloud')); cloud.disabled = !state.firebase.cloudAllowed || state.offline || state.mode === 'only_on_device' || state.busy || !state.shield || !state.cloudReviewed; cloud.dataset.testid = 'cloud-audit';
    footer.append(connection,mode,consent,cloud); main.append(footer);
    if (state.status || state.error || state.audit?.fallbackReason) {
      const status = el('p','status' + (state.error ? ' status-error' : ''),[...new Set([state.error || state.status,state.audit?.fallbackReason].filter(Boolean))].join(' · ')); status.setAttribute('role','status'); status.tabIndex = -1; main.append(status);
    }
    root.replaceChildren(header,main);
    root.querySelectorAll<HTMLElement>('button,select,textarea,input,summary').forEach((n,i) => {
      n.dataset.focuskey = n.tagName + ':' + (n.getAttribute('aria-label') || n.textContent || i);
    });
    if (focusKey) Array.from(root.querySelectorAll<HTMLElement>('[data-focuskey]')).find(n => n.dataset.focuskey === focusKey)?.focus({preventScroll:true});
    if (sameSource) root.querySelectorAll('.pane-scroll').forEach((n,i) => {
      if (i !== 2 || sameSelection) n.scrollTop = oldPos[i] ?? 0;
    });
  }
  const dragIn = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); dragDepth++; root.classList.add('dragging'); } };
  const dragOut = () => { if (--dragDepth <= 0) { dragDepth = 0; root.classList.remove('dragging'); } };
  const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
  const drop = (e: DragEvent) => { const f = e.dataTransfer?.files[0]; if (f) { e.preventDefault(); dragDepth=0; root.classList.remove('dragging'); actions.onImport(f); } };
  const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { removePeek(); if (exportOpen || pendingHybrid) { exportOpen = false; pendingHybrid = null; render(state); } } };
  root.addEventListener('dragenter',dragIn); root.addEventListener('dragleave',dragOut); root.addEventListener('dragover',over); root.addEventListener('drop',drop); root.addEventListener('keydown',key);
  return {render,destroy() { removePeek(); root.removeEventListener('dragenter',dragIn); root.removeEventListener('dragleave',dragOut); root.removeEventListener('dragover',over); root.removeEventListener('drop',drop); root.removeEventListener('keydown',key); root.replaceChildren(); }};
}
