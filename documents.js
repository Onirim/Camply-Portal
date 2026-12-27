// ══════════════════════════════════════════════════════════════
// Camply TTRPG Manager — Module Documents
// ══════════════════════════════════════════════════════════════

// ── État ──────────────────────────────────────────────────────
let documents         = {};
let followedDocuments = {};
let editingDocId      = null;
let editingDocIsFollowed = false;
let docState          = null;

// ── État tags documents ───────────────────────────────────────
let allDocTags          = [];
let docTagMap           = {};   // docId → [tagId, ...]
let activeDocTagFilters = [];
let filterFollowedDocs  = false;

// ══════════════════════════════════════════════════════════════
// CHARGEMENT
// ══════════════════════════════════════════════════════════════

async function loadDocumentsFromDB() {
  const { data, error } = await sb
    .from('documents')
    .select('id, title, content, is_public, allow_write_share, ai_context_enabled, user_id, illustration_url, illustration_position, updated_at')
    .eq('universe_id', currentUniverse.id)
    .order('updated_at', { ascending: false });
  if (error) { console.error('Erreur chargement documents:', error); return; }

  const ownerIds = [...new Set((data || []).filter(r => r.user_id !== currentUser.id).map(r => r.user_id))];
  let ownerMap = {};
  if (ownerIds.length) {
    const { data: profiles } = await sb.from('profiles').select('id, username').in('id', ownerIds);
    (profiles || []).forEach(p => { ownerMap[p.id] = p.username; });
  }

  documents = {};
  followedDocuments = {};
  (data || []).forEach(r => {
    if (r.user_id === currentUser.id) {
      documents[r.id] = { ...r };
    } else {
      followedDocuments[r.id] = { ...r, _followed: true, _owner_name: ownerMap[r.user_id] || '?' };
    }
  });
  await loadDocTagsFromDB();
}

async function loadDocTagsFromDB() {
  const { data: tags } = await sb.from('doc_tags').select('*').eq('universe_id', currentUniverse.id).order('name');
  allDocTags = tags || [];
  const { data: docTags } = await sb.from('document_tags')
    .select('document_id, tag_id').eq('universe_id', currentUniverse.id);
  docTagMap = {};
  (docTags || []).forEach(({ document_id, tag_id }) => {
    if (!docTagMap[document_id]) docTagMap[document_id] = [];
    docTagMap[document_id].push(tag_id);
  });
}

// ══════════════════════════════════════════════════════════════
// CRUD
// ══════════════════════════════════════════════════════════════

async function saveDocumentToDB() {
  if (!docState.title.trim()) { showToast(t('alert_doc_no_title')); return; }
  const isUUID = editingDocId &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(editingDocId);

  let targetId = isUUID ? editingDocId : null;
  if (docIllusStaging) {
    if (!targetId) targetId = crypto.randomUUID();
    const { url, error: promoteError } = await promoteStagedIllustration(
      'character-illustrations', docIllusStaging, `${currentUser.id}/doc_${targetId}.jpg`, docState.illustration_url
    );
    docState.illustration_url = url;
    docIllusStaging = null;
    if (promoteError) showToast(t('toast_illus_upload_error') + promoteError.message);
  }

  const payload = {
    title:                 docState.title.trim(),
    content:               docState.content,
    illustration_url:      docState.illustration_url || '',
    illustration_position: docState.illustration_position || 0,
  };
  if (!editingDocIsFollowed) {
    payload.user_id = currentUser.id;
    payload.universe_id = currentUniverse.id;
    payload.is_public = docState.is_public || false;
    payload.allow_write_share = docState.allow_write_share || false;
    if (targetId && !isUUID) payload.id = targetId;
  }
  if (isUniverseGM()) payload.ai_context_enabled = docState.ai_context_enabled !== false;

  let result;
  if (isUUID) {
    result = await sb.from('documents').update(payload)
      .eq('id', editingDocId).eq('universe_id', currentUniverse.id).select('id').single();
  } else {
    editingDocId = null;
    result = await sb.from('documents').insert(payload).select('id').single();
  }
  if (result.error) { showToast(t('toast_doc_save_error')); return; }

  editingDocId = result.data.id;
  if (editingDocIsFollowed) {
    followedDocuments[editingDocId] = { ...followedDocuments[editingDocId], ...docState, id: editingDocId };
  } else {
    documents[editingDocId] = { ...docState, id: editingDocId };
  }
  showToast(t('toast_doc_saved'));
}

async function deleteDocumentFromDB(id) {
  const src = documents[id] || followedDocuments[id];
  const title = src?.title || 'ce document';
  if (!confirm(ti('confirm_delete_doc', { title }))) return;
  const illustrationUrl = src?.illustration_url || '';
  const { error } = await sb.from('documents').delete().eq('id', id).eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('toast_doc_delete_error')); return; }
  delete documents[id];
  delete followedDocuments[id];
  delete docTagMap[id];
  if (illustrationUrl) await deleteStorageFile(illustrationUrl);
  renderDocumentsList();
  showView('documents');
}

// ══════════════════════════════════════════════════════════════
// RENDU — LISTE
// ══════════════════════════════════════════════════════════════

function renderDocumentsList() {
  renderDocFilters();
  const grid  = document.getElementById('doc-grid');
  const empty = document.getElementById('doc-empty-state');
  let ownKeys      = Object.keys(documents).sort((a,b) => (documents[a].title||'').localeCompare(documents[b].title||''));
  let followedKeys = Object.keys(followedDocuments).sort((a,b) => (followedDocuments[a].title||'').localeCompare(followedDocuments[b].title||''));
  if (filterFollowedDocs) ownKeys = [];
  if (activeDocTagFilters.length) {
    ownKeys      = ownKeys.filter(id => activeDocTagFilters.every(fid => (docTagMap[id]||[]).includes(fid)));
    followedKeys = followedKeys.filter(id => activeDocTagFilters.every(fid => (docTagMap[id]||[]).includes(fid)));
  }
  const total = Object.keys(documents).length + Object.keys(followedDocuments).length;
  document.getElementById('doc-count-badge').textContent = total ? `(${total})` : '';
  const allKeys = [...ownKeys, ...followedKeys];
  unreadMarkers.refreshNavBadges({ followedChars, followedDocuments, followedChronicles, chrEntries });
  if (!allKeys.length) { grid.innerHTML = ''; empty.style.display = 'flex'; return; }
  empty.style.display = 'none';
  grid.innerHTML = [
    ...ownKeys.map(id    => docCardHTML(id, documents[id], false)),
    ...followedKeys.map(id => docCardHTML(id, followedDocuments[id], true)),
  ].join('');
}

function renderDocFilters() {
  const bar      = document.getElementById('doc-filters');
  const list     = document.getElementById('doc-filter-tags-list');
  const clearBtn = document.getElementById('doc-filter-clear-btn');
  const hasFollowed = Object.keys(followedDocuments).length > 0;
  const hasFilters  = allDocTags.length || hasFollowed;
  if (!hasFilters) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  const followedBtn = hasFollowed ? `
    <button class="filter-tag ${filterFollowedDocs ? 'active' : ''}"
      style="background:rgba(155,125,232,0.12);color:var(--sup)"
      onclick="toggleFollowedDocFilter()">${t('roster_filter_followed')}</button>` : '';
  list.innerHTML = followedBtn + allDocTags.map(tg => {
    const active = activeDocTagFilters.includes(tg.id);
    return `<button class="filter-tag ${active ? 'active' : ''}"
      style="background:${tg.color}18;color:${tg.color}"
      onclick="toggleDocTagFilter('${tg.id}')">${esc(tg.name)}</button>`;
  }).join('');
  clearBtn.style.display = (activeDocTagFilters.length || filterFollowedDocs) ? 'inline-block' : 'none';
}

function toggleFollowedDocFilter() {
  filterFollowedDocs = !filterFollowedDocs;
  renderDocumentsList();
}

function toggleDocTagFilter(tagId) {
  const idx = activeDocTagFilters.indexOf(tagId);
  if (idx >= 0) activeDocTagFilters.splice(idx, 1);
  else activeDocTagFilters.push(tagId);
  renderDocumentsList();
}

function clearDocTagFilters() {
  activeDocTagFilters = [];
  filterFollowedDocs = false;
  renderDocumentsList();
}

function docCardHTML(id, d, isFollowed) {
  const previewTxt = markdownPreview(d.content, 180);
  const date = d.updated_at
    ? new Date(d.updated_at).toLocaleDateString(currentLang === 'en' ? 'en-GB' : 'fr-FR', { day:'numeric', month:'short', year:'numeric' })
    : '';

  const cardTags = (docTagMap[id]||[]).map(tid => {
    const tg = allDocTags.find(x => x.id === tid);
    return tg ? `<span class="tag-chip" style="background:${tg.color}22;color:${tg.color};border:1px solid ${tg.color}44">${esc(tg.name)}</span>` : '';
  }).join('');
  const tagBtn = isUniverseGM() ? `
        <button class="icon-btn" onclick="event.stopPropagation();editDocTags('${id}')" title="${t('card_manage_tags')}">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 4h14M1 8h10M1 12h6"/></svg>
        </button>` : '';

  if (isFollowed) {
    const unreadDot = unreadMarkers.cardDotHTML(unreadMarkers.isDocumentUnread(id, false));
    return `<div class="doc-card" onclick="openDocReader('${id}')">${unreadDot}
      ${d.illustration_url ? `<img class="card-illus" src="${esc(d.illustration_url)}" style="object-position:center ${d.illustration_position||0}%" onclick="event.stopPropagation();openLightbox('${esc(d.illustration_url)}')" alt="">` : ''}
      <div class="doc-card-actions">
        ${(d.allow_write_share || isUniverseGM()) ? `<button class="icon-btn" onclick="event.stopPropagation();openDocEditor('${id}')" title="${t('btn_edit')}">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 2l3 3-9 9H2v-3z"/></svg>
        </button>` : ''}
        ${isUniverseGM() ? `<button class="icon-btn danger" onclick="event.stopPropagation();deleteDocumentFromDB('${id}')" title="${t('btn_delete')}">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="3,4 13,4"/><path d="M5 4V2h6v2M6 7v5M10 7v5"/><path d="M4 4l1 10h6l1-10"/></svg>
        </button>` : ''}
        ${tagBtn}
      </div>
      <div class="doc-card-title">${esc(d.title) || 'Sans titre'}</div>
      <div class="doc-card-preview">${esc(previewTxt)}</div>
      ${cardTags ? `<div class="card-tags">${cardTags}</div>` : ''}
      <div class="doc-card-footer">
        <span class="followed-badge">${t('followed_badge')}</span>
        <span class="doc-card-owner">${t('followed_owner_prefix')}${esc(d._owner_name)}</span>
        <span class="doc-card-date">${date}</span>
      </div>
    </div>`;
  }

  const visTag = d.is_public
    ? `<span class="card-visibility public">${t('visibility_public')}</span>`
    : `<span class="card-visibility private">${t('visibility_private')}</span>`;

  return `<div class="doc-card" onclick="openDocReader('${id}')">
    ${d.illustration_url ? `<img class="card-illus" src="${esc(d.illustration_url)}" style="object-position:center ${d.illustration_position||0}%" onclick="event.stopPropagation();openLightbox('${esc(d.illustration_url)}')" alt="">` : ''}
    <div class="doc-card-actions">
      <button class="icon-btn" onclick="event.stopPropagation();openDocEditor('${id}')" title="${t('btn_edit')}">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M11 2l3 3-9 9H2v-3z"/></svg>
      </button>
      ${tagBtn}
      <button class="icon-btn danger" onclick="event.stopPropagation();deleteDocumentFromDB('${id}')" title="${t('btn_delete')}">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"><polyline points="3,4 13,4"/><path d="M5 4V2h6v2M6 7v5M10 7v5"/><path d="M4 4l1 10h6l1-10"/></svg>
      </button>
    </div>
    <div class="doc-card-title">${esc(d.title) || 'Sans titre'}</div>
    <div class="doc-card-preview">${esc(previewTxt)}</div>
    ${cardTags ? `<div class="card-tags">${cardTags}</div>` : ''}
    <div class="doc-card-footer">
      ${visTag}
      <span class="doc-card-date">${date}</span>
    </div>
  </div>`;
}

// ══════════════════════════════════════════════════════════════
// FORMULAIRE ÉDITEUR
// ══════════════════════════════════════════════════════════════

let docIllusStaging = null; // chemin de staging en attente de sauvegarde, ou null

function newDocument() {
  if (docIllusStaging) { discardStagedIllustration('character-illustrations', docIllusStaging); docIllusStaging = null; }
  editingDocId = null;
  editingDocIsFollowed = false;
  docState = { title:'', content:'', is_public:false, allow_write_share:false, ai_context_enabled:true,
               illustration_url:'', illustration_position:0 };
  showView('doc-editor');
  populateDocEditor();
}

function openDocEditor(id) {
  if (docIllusStaging) { discardStagedIllustration('character-illustrations', docIllusStaging); docIllusStaging = null; }
  editingDocId = id;
  editingDocIsFollowed = !!followedDocuments[id] && !documents[id];
  const sourceDoc = documents[id] || followedDocuments[id];
  docState = { ...sourceDoc };
  showView('doc-editor');
  populateDocEditor();
}

function populateDocEditor() {
  document.getElementById('doc-f-title').value   = docState.title || '';
  document.getElementById('doc-f-content').value = docState.content || '';
  const pub = document.getElementById('doc-f-public');
  pub.checked = docState.is_public || false;
  pub.disabled = editingDocIsFollowed;
  const writeShare = document.getElementById('doc-f-write-share');
  if (writeShare) {
    writeShare.checked = docState.allow_write_share || false;
    writeShare.disabled = editingDocIsFollowed || !pub.checked;
  }
  const aiContextRow = document.getElementById('doc-ai-context-row');
  const aiContext = document.getElementById('doc-f-ai-context');
  if (aiContextRow && aiContext) {
    aiContextRow.style.display = isUniverseGM() ? '' : 'none';
    aiContext.checked = docState.ai_context_enabled !== false;
    aiContext.disabled = !isUniverseGM();
    updateDocAIContextHint();
  }
  document.getElementById('doc-public-label').textContent =
    pub.checked ? t('share_code_active_doc') : t('share_code_inactive_doc');
  setDocIllusPreview(docState.illustration_url || '', docState.illustration_position || 0);
  updateDocPreview();
}

function updateDocForm() {
  docState.title     = document.getElementById('doc-f-title').value;
  const contentEl = document.getElementById('doc-f-content');
  docState.content   = normalizeMarkdownTextarea(contentEl);
  if (!editingDocIsFollowed) {
    docState.is_public = document.getElementById('doc-f-public').checked;
    const writeShare = document.getElementById('doc-f-write-share');
    docState.allow_write_share = !!writeShare?.checked && docState.is_public;
    if (writeShare && !docState.is_public) writeShare.checked = false;
  }
  document.getElementById('doc-public-label').textContent =
    docState.is_public ? t('share_code_active_doc') : t('share_code_inactive_doc');
  if (isUniverseGM()) {
    const aiContext = document.getElementById('doc-f-ai-context');
    if (aiContext) docState.ai_context_enabled = aiContext.checked;
  }
  updateDocAIContextHint();
  updateDocPreview();
}

function updateDocAIContextHint() {
  const checkbox = document.getElementById('doc-f-ai-context');
  const hint = document.getElementById('doc-ai-context-hint');
  if (hint && checkbox) {
    hint.textContent = t(checkbox.checked ? 'doc_ai_context_enabled_hint' : 'doc_ai_context_disabled_hint');
  }
}

function updateDocPreview() {
  docState.title   = document.getElementById('doc-f-title').value;
  const contentEl = document.getElementById('doc-f-content');
  docState.content = normalizeMarkdownTextarea(contentEl);
  const preview = document.getElementById('doc-preview-content');
  const titleHtml = docState.title
    ? `<h1 class="doc-reader-title">${esc(docState.title)}</h1>` : '';
  const bodyHtml = docState.content
    ? renderMarkdown(docState.content)
    : `<p class="doc-empty-preview">${t('doc_preview_empty')}</p>`;
  preview.innerHTML = titleHtml + `<div class="doc-reader-body">${bodyHtml}</div>`;
}

function switchDocTab(tab) {
  const form    = document.getElementById('doc-editor-form');
  const preview = document.getElementById('doc-preview-panel');
  const btnF    = document.getElementById('doc-mob-tab-form');
  const btnP    = document.getElementById('doc-mob-tab-preview');
  if (tab === 'form') {
    form.classList.remove('mob-hidden'); preview.classList.add('mob-hidden');
    btnF?.classList.add('active');       btnP?.classList.remove('active');
  } else {
    form.classList.add('mob-hidden');    preview.classList.remove('mob-hidden');
    btnF?.classList.remove('active');    btnP?.classList.add('active');
  }
}

// ══════════════════════════════════════════════════════════════
// LECTEUR
// ══════════════════════════════════════════════════════════════

function openDocReader(id) {
  const d = followedDocuments[id] || documents[id];
  if (!d) return;
  const isOwn = !!documents[id];
  if (!isOwn) unreadMarkers.markDocumentRead(id);

  // ── Rendu du contenu Markdown dans un div temporaire ──
  const tempDiv = document.createElement('div');
  tempDiv.innerHTML = d.content ? renderMarkdown(d.content) : '';

  // ── Collecte les H1 et H2 pour l'index ────────────────
  const headings = [];
  tempDiv.querySelectorAll('h1, h2, h3').forEach((el, idx) => {
    const level = parseInt(el.tagName[1]);
    const text  = el.textContent.trim();
    const anchorId = `doc-h-${idx}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`;
    el.id = anchorId;
    headings.push({ level, text, id: anchorId });
  });

  const hasIndex = headings.length > 0;

  // ── Construit le TOC ───────────────────────────────────
  let tocHtml = '';
  if (hasIndex) {
    const tocItems = headings.map(h => `
      <li class="doc-toc-item">
        <div class="doc-toc-link" data-level="${h.level}" data-target="${h.id}"
          onclick="docTocScrollTo('${h.id}')" title="${esc(h.text)}">
          ${esc(h.text)}
        </div>
      </li>`).join('');
    tocHtml = `
      <nav class="doc-reader-toc">
        <div class="doc-reader-toc-header">
          <div class="doc-reader-toc-title">Index</div>
        </div>
        <ul class="doc-reader-toc-list" id="doc-reader-toc-list">${tocItems}</ul>
      </nav>`;
  }

  // ── Illustration ───────────────────────────────────────
  const illusHtml = d.illustration_url
    ? `<img class="doc-reader-illus" src="${esc(d.illustration_url)}"
        style="object-position:center ${d.illustration_position||0}%"
        onclick="openLightbox('${esc(d.illustration_url)}')" alt="">` : '';

  // ── Bannière ───────────────────────────────────────────
  const canEdit = isOwn || (!!followedDocuments[id] && (!!d.allow_write_share || isUniverseGM()));
  const bannerHtml = canEdit
    ? `<div class="doc-reader-header">
        <button class="btn-cancel" onclick="openDocEditor('${id}')">
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" width="13" height="13"><path d="M11 2l3 3-9 9H2v-3z"/></svg>
          ${t('btn_edit')}
        </button>
       </div>`
    : `<div class="shared-banner">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="3" r="1.5"/><circle cx="4" cy="8" r="1.5"/><circle cx="12" cy="13" r="1.5"/>
          <line x1="5.5" y1="7" x2="10.5" y2="4.3"/><line x1="5.5" y1="9" x2="10.5" y2="11.7"/>
        </svg>
        ${t('doc_reader_banner')}
       </div>`;

  const metaHtml = d._owner_name
    ? `<div class="doc-reader-meta">${t('followed_owner_prefix')}${esc(d._owner_name)}</div>` : '';

  // ── Corps final ────────────────────────────────────────
  const contentHtml = `
    ${bannerHtml}
    ${illusHtml}
    <h1 class="doc-reader-title">${esc(d.title)}</h1>
    ${metaHtml}
    <div class="doc-reader-body">${tempDiv.innerHTML}</div>`;

  // ── Injecte dans le layout ────────────────────────────
  const view = document.getElementById('view-doc-reader');
  view.innerHTML = hasIndex
    ? `<div class="doc-reader-layout">
        ${tocHtml}
        <div class="doc-reader-main" id="doc-reader-main">
          <div id="doc-reader-content">${contentHtml}</div>
        </div>
       </div>`
    : `<div id="doc-reader-content">${contentHtml}</div>`;

  showView('doc-reader');
  unreadMarkers.refreshNavBadges({ followedChars, followedDocuments, followedChronicles, chrEntries });
  setHash('doc', id);

  // ── Scroll spy ────────────────────────────────────────
  if (hasIndex) {
    requestAnimationFrame(() => _initDocScrollSpy(headings));
  }
}

function shareDocReaderBtn() {
  const hash = window.location.hash.slice(1);
  if (!hash.startsWith('doc/')) return;
  const docId = hash.split('/')[1];
  const d = documents[docId] || followedDocuments[docId];
  if (!d?.is_public) { showToast(t('toast_doc_share_need_public')); return; }
  copyUrl(buildShareUrl('doc', docId));
}

function docTocScrollTo(id) {
  const target = document.getElementById(id);
  if (!target) return;
  const main = document.getElementById('doc-reader-main');
  if (main && main.scrollHeight > main.clientHeight + 1) {
    const mainTop    = main.getBoundingClientRect().top;
    const targetTop  = target.getBoundingClientRect().top;
    const offset     = targetTop - mainTop + main.scrollTop - 24;
    main.scrollTo({ top: offset, behavior: 'smooth' });
  } else {
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function _initDocScrollSpy(headings) {
  const main = document.getElementById('doc-reader-main');
  if (!main || !headings.length) return;
  if (window._docReaderObserver) window._docReaderObserver.disconnect();

  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        document.querySelectorAll('.doc-toc-link').forEach(el => {
          el.classList.toggle('active', el.dataset.target === entry.target.id);
        });
      }
    });
  }, { root: main, rootMargin: '-10% 0px -75% 0px', threshold: 0 });

  headings.forEach(h => {
    const el = document.getElementById(h.id);
    if (el) observer.observe(el);
  });
  window._docReaderObserver = observer;
}

// ══════════════════════════════════════════════════════════════
// ILLUSTRATION
// ══════════════════════════════════════════════════════════════

function docIllusZoneClick() {
  if (!docState.illustration_url) document.getElementById('doc-illus-input').click();
}

function setDocIllusPreview(url, position) {
  const img         = document.getElementById('doc-illus-preview-img');
  const placeholder = document.getElementById('doc-illus-placeholder');
  const zone        = document.getElementById('doc-illus-zone');
  const sliderWrap  = document.getElementById('doc-illus-slider-wrap');
  const slider      = document.getElementById('doc-illus-pos-slider');
  const pos = position !== undefined ? position : (docState?.illustration_position || 0);
  if (url) {
    img.src = url; img.style.display = 'block';
    img.style.objectPosition = `center ${pos}%`;
    placeholder.style.display = 'none';
    zone.classList.add('has-image');
    sliderWrap.classList.add('visible'); slider.value = pos;
  } else {
    img.src = ''; img.style.display = 'none';
    placeholder.style.display = 'flex';
    zone.classList.remove('has-image');
    sliderWrap.classList.remove('visible'); slider.value = 0;
  }
}

function updateDocIllusPosition(val) {
  docState.illustration_position = parseInt(val);
  const img = document.getElementById('doc-illus-preview-img');
  if (img) img.style.objectPosition = `center ${val}%`;
}

async function uploadDocIllustration(input) {
  const file = input.files[0];
  if (!file) return;
  if (!currentUser) { showToast(t('toast_upload_no_user')); return; }
  if (file.size > 3 * 1024 * 1024) { showToast(t('toast_illus_too_large')); return; }
  document.getElementById('doc-illus-uploading').classList.add('active');
  if (docIllusStaging) await discardStagedIllustration('character-illustrations', docIllusStaging);
  const blob = await compressImage(file);
  const { path, url, error } = await stageIllustrationUpload('character-illustrations', currentUser.id, blob);
  document.getElementById('doc-illus-uploading').classList.remove('active');
  if (error) { showToast(t('toast_illus_upload_error') + error.message); return; }
  docIllusStaging = path;
  docState.illustration_url      = url;
  docState.illustration_position = 0;
  setDocIllusPreview(docState.illustration_url, 0);
  showToast(t('toast_illus_added'));
  input.value = '';
}

async function removeDocIllustration() {
  if (!docState.illustration_url) return;
  if (docIllusStaging) {
    await discardStagedIllustration('character-illustrations', docIllusStaging);
    docIllusStaging = null;
  } else {
    await deleteStorageFile(docState.illustration_url);
  }
  docState.illustration_url      = '';
  docState.illustration_position = 0;
  setDocIllusPreview('', 0);
}

// ══════════════════════════════════════════════════════════════
// TAGS — Modale de gestion (carte document, au survol)
// Les tags de documents sont partagés dans l'univers et ne sont gérés
// que par son propriétaire ou ses MJ.
// ══════════════════════════════════════════════════════════════

let editingTagDocId = null;

function editDocTags(docId) {
  if (!isUniverseGM()) return;
  editingTagDocId = docId;
  const d = documents[docId] || followedDocuments[docId];
  const tags = (docTagMap[docId] || [])
    .map(tid => allDocTags.find(x => x.id === tid)).filter(Boolean);
  renderDocTagChips(docId, tags);
  document.getElementById('doc-tag-modal-name').textContent = d?.title || '';
  document.getElementById('doc-tag-modal').style.display = 'flex';
  document.getElementById('doc-tag-input').value = '';
  document.getElementById('doc-tag-autocomplete').style.display = 'none';
}

function closeDocTagModal() {
  document.getElementById('doc-tag-modal').style.display = 'none';
  editingTagDocId = null;
}

function renderDocTagChips(docId, tags) {
  const container = document.getElementById('doc-tag-chips');
  const list = tags || (docTagMap[docId] || [])
    .map(tid => allDocTags.find(x => x.id === tid)).filter(Boolean);
  container.innerHTML = list.map(tg => `
    <span class="tag-chip" style="background:${tg.color}22;color:${tg.color};border:1px solid ${tg.color}44">
      ${esc(tg.name)}
      <button class="tag-remove" onclick="removeDocTag('${docId}','${tg.id}')" tabindex="-1">×</button>
    </span>`).join('');
}

async function removeDocTag(docId, tagId) {
  if (!isUniverseGM()) return;
  const { error } = await sb.from('document_tags')
    .delete()
    .eq('document_id', docId)
    .eq('tag_id', tagId)
    .eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('toast_tag_add_error')); return; }
  await loadDocTagsFromDB();

  renderDocTagChips(docId);
  renderDocumentsList();
}

async function addDocTag(name) {
  if (!isUniverseGM()) return;
  name = name.trim();
  if (!name || !editingTagDocId) return;
  let tg = allDocTags.find(x => x.name.toLowerCase() === name.toLowerCase());
  if (!tg) {
    const color = randomTagColor();
    const { data, error } = await sb.from('doc_tags')
      .insert({ universe_id: currentUniverse.id, name, color }).select().single();
    if (error) {
      const { data: existing } = await sb.from('doc_tags').select('*')
        .eq('universe_id', currentUniverse.id)
        .eq('normalized_name', name.toLowerCase())
        .maybeSingle();
      if (!existing) { showToast(t('toast_tag_error')); return; }
      tg = existing;
    } else {
      tg = data;
      allDocTags.push(tg);
      allDocTags.sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  const docId = editingTagDocId;
  if (!(docTagMap[docId] || []).includes(tg.id)) {
    const { error } = await sb.from('document_tags').insert({
      document_id: docId, tag_id: tg.id, universe_id: currentUniverse.id
    });
    if (error) { showToast(t('toast_tag_add_error')); return; }
    await loadDocTagsFromDB();
    renderDocTagChips(docId);
    renderDocumentsList();
  }
  document.getElementById('doc-tag-input').value = '';
  document.getElementById('doc-tag-autocomplete').style.display = 'none';
}

function onDocTagInput(val) {
  if (!isUniverseGM() || !editingTagDocId) return;
  const ac = document.getElementById('doc-tag-autocomplete');
  ac.onclick = e => {
    const item = e.target.closest('[data-create-tag]');
    if (item) addDocTag(item.dataset.createTag);
  };
  const q = val.trim().toLowerCase();
  const assigned = docTagMap[editingTagDocId] || [];
  const filtered = allDocTags.filter(tg => !assigned.includes(tg.id) && (!q || tg.name.toLowerCase().includes(q)));
  const exactMatch = allDocTags.find(tg => tg.name.toLowerCase() === q);
  const showCreate = q && !exactMatch;
  if (!filtered.length && !showCreate) { ac.style.display = 'none'; return; }
  ac.innerHTML = [
    ...filtered.map(tg => `
      <div class="tags-autocomplete-item" onclick="selectDocTag('${tg.id}')">
        <span class="dot" style="background:${tg.color}"></span>${esc(tg.name)}
      </div>`),
    showCreate ? `
      <div class="tags-autocomplete-item" data-create-tag="${esc(val.trim())}">
        <span class="dot" style="background:${randomTagColor()}"></span>${esc(val.trim())}
        <span class="new-hint">${t('editor_tag_create_hint')}</span>
      </div>` : ''
  ].join('');
  ac.style.display = 'block';
}

async function selectDocTag(tagId) {
  if (!isUniverseGM()) return;
  const tg = allDocTags.find(x => x.id === tagId);
  if (!tg || !editingTagDocId) return;
  const docId = editingTagDocId;
  if (!(docTagMap[docId] || []).includes(tg.id)) {
    const { error } = await sb.from('document_tags')
      .insert({ document_id: docId, tag_id: tg.id, universe_id: currentUniverse.id });
    if (error) {
      showToast(t('toast_tag_add_error')); return;
    }
    await loadDocTagsFromDB();
    renderDocTagChips(docId);
    renderDocumentsList();
  }
  document.getElementById('doc-tag-input').value = '';
  document.getElementById('doc-tag-autocomplete').style.display = 'none';
}

function onDocTagKeydown(e) {
  if (!isUniverseGM()) return;
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const ac = document.getElementById('doc-tag-autocomplete');
    const active = ac.querySelector('.tags-autocomplete-item.active');
    if (active) active.click();
    else { const v = e.target.value.trim(); if (v) addDocTag(v); }
  } else if (e.key === 'Escape') {
    document.getElementById('doc-tag-autocomplete').style.display = 'none';
  }
}
