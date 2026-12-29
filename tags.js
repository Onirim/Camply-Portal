// ══════════════════════════════════════════════════════════════
// Camply TTRPG Manager — Module Tags
// ══════════════════════════════════════════════════════════════

// ── Couleurs prédéfinies ──────────────────────────────────────
const TAG_COLORS = [
  '#e05c5c', '#e07a3a', '#e8c46a', '#5cbf7a',
  '#5c9be0', '#9b7de8', '#e05c9b', '#5cbfbf',
];

function randomTagColor() {
  return TAG_COLORS[Math.floor(Math.random() * TAG_COLORS.length)];
}

function characterTagLabel(tag) {
  if (!tag) return '';
  const key = String(tag.name || '').trim().toLowerCase();
  if (key === 'pc') return t('character_type_pj');
  if (key === 'npc') return t('character_type_pnj');
  return tag.name || '';
}

function findCharacterTagByLabel(name) {
  const query = String(name || '').trim().toLowerCase();
  return allTags.find(tag =>
    String(tag.name || '').trim().toLowerCase() === query
    || characterTagLabel(tag).trim().toLowerCase() === query
  );
}

// ══════════════════════════════════════════════════════════════
// TAGS — Filtre roster
// ══════════════════════════════════════════════════════════════

function renderRosterFilters() {
  const bar      = document.getElementById('roster-filters');
  const list     = document.getElementById('filter-tags-list');
  const clearBtn = document.getElementById('filter-clear-btn');
  const hasFollowed = Object.keys(followedChars).length > 0;
  const hasFilters  = allTags.length || hasFollowed;
  if (!hasFilters) { bar.style.display = 'none'; return; }
  bar.style.display = 'flex';
  const followedBtn = hasFollowed ? `
    <button class="filter-tag ${filterFollowed ? 'active' : ''}"
      style="background:rgba(155,125,232,0.12);color:var(--sup)"
      onclick="toggleFollowedFilter()">${t('roster_filter_followed')}</button>` : '';
  list.innerHTML = followedBtn + allTags.map(tg => {
    const active = activeTagFilters.includes(tg.id);
    return `<button class="filter-tag ${active ? 'active' : ''}"
      style="background:${tg.color}18;color:${tg.color}"
      onclick="toggleTagFilter('${tg.id}')">${esc(characterTagLabel(tg))}</button>`;
  }).join('');
  clearBtn.style.display = (activeTagFilters.length || filterFollowed) ? 'inline-block' : 'none';
}

function toggleFollowedFilter() {
  filterFollowed = !filterFollowed;
  renderRosterFilters();
  renderList();
}

function toggleTagFilter(tagId) {
  const idx = activeTagFilters.indexOf(tagId);
  if (idx >= 0) activeTagFilters.splice(idx, 1);
  else activeTagFilters.push(tagId);
  renderRosterFilters();
  renderList();
}

function clearTagFilters() {
  activeTagFilters = [];
  filterFollowed = false;
  renderRosterFilters();
  renderList();
}

// ══════════════════════════════════════════════════════════════
// TAGS — Modale de gestion (carte personnage, au survol)
// Les tags manuels sont partagés dans l'univers et ne sont gérés que par
// son propriétaire ou ses MJ.
// ══════════════════════════════════════════════════════════════

let editingTagCharId = null;

function editCharTags(charId) {
  if (!isUniverseGM()) return;
  editingTagCharId = charId;
  const c = chars[charId] || followedChars[charId];
  const tags = (charTagMap[charId] || [])
    .map(tid => allTags.find(x => x.id === tid)).filter(Boolean);
  renderCharTagChips(charId, tags);
  document.getElementById('char-tag-modal-name').textContent = c?.name || '';
  document.getElementById('char-tag-modal').style.display = 'flex';
  document.getElementById('char-tag-input').value = '';
  document.getElementById('char-tag-autocomplete').style.display = 'none';
}

function closeCharTagModal() {
  document.getElementById('char-tag-modal').style.display = 'none';
  editingTagCharId = null;
}

function renderCharTagChips(charId, tags) {
  const container = document.getElementById('char-tag-chips');
  const list = tags || (charTagMap[charId] || [])
    .map(tid => allTags.find(x => x.id === tid)).filter(Boolean);
  container.innerHTML = list.map(tg => `
    <span class="tag-chip" style="background:${tg.color}22;color:${tg.color};border:1px solid ${tg.color}44">
      ${esc(characterTagLabel(tg))}
      ${manualCharTagMap[charId]?.includes(tg.id) ? `<button class="tag-remove" onclick="removeCharTag('${charId}','${tg.id}')" tabindex="-1">×</button>` : ''}
    </span>`).join('');
}

async function removeCharTag(charId, tagId) {
  if (!isUniverseGM() || !(manualCharTagMap[charId] || []).includes(tagId)) return;
  const { error } = await sb.from('character_tags')
    .delete()
    .eq('source', 'manual')
    .eq('character_id', charId)
    .eq('tag_id', tagId)
    .eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('toast_tag_add_error')); return; }
  await loadTagsFromDB();
  renderCharTagChips(charId);
  renderList();
}

async function addCharTag(name) {
  if (!isUniverseGM()) return;
  name = name.trim();
  if (!name || !editingTagCharId) return;
  let tg = findCharacterTagByLabel(name);
  if (!tg) {
    const color = randomTagColor();
    const { data, error } = await sb.from('tags')
      .insert({ universe_id: currentUniverse.id, name, color })
      .select().single();
    if (error) {
      const { data: existing } = await sb.from('tags').select('*')
        .eq('universe_id', currentUniverse.id)
        .eq('normalized_name', name.toLowerCase())
        .maybeSingle();
      if (!existing) { showToast(t('toast_tag_error')); return; }
      tg = existing;
    } else {
      tg = data;
      allTags.push(tg);
      allTags.sort((a, b) => a.name.localeCompare(b.name));
    }
  }
  const charId = editingTagCharId;
  if (!(manualCharTagMap[charId] || []).includes(tg.id)) {
    const { error } = await sb.from('character_tags').insert({
      character_id: charId, tag_id: tg.id, universe_id: currentUniverse.id, source: 'manual'
    });
    if (error) { showToast(t('toast_tag_add_error')); return; }
    await loadTagsFromDB();
    renderCharTagChips(charId);
    renderRosterFilters();
    renderList();
  }
  document.getElementById('char-tag-input').value = '';
  document.getElementById('char-tag-autocomplete').style.display = 'none';
}

function onCharTagInput(val) {
  if (!isUniverseGM() || !editingTagCharId) return;
  const ac = document.getElementById('char-tag-autocomplete');
  ac.onclick = e => {
    const item = e.target.closest('[data-create-tag]');
    if (item) addCharTag(item.dataset.createTag);
  };
  const q = val.trim().toLowerCase();
  const assigned = manualCharTagMap[editingTagCharId] || [];
  const filtered = allTags.filter(tg => !assigned.includes(tg.id) && (
    !q || tg.name.toLowerCase().includes(q) || characterTagLabel(tg).toLowerCase().includes(q)
  ));
  const exactMatch = findCharacterTagByLabel(q);
  const showCreate = q && !exactMatch;
  if (!filtered.length && !showCreate) { ac.style.display = 'none'; return; }
  ac.innerHTML = [
    ...filtered.map(tg => `
      <div class="tags-autocomplete-item" onclick="selectCharTag('${tg.id}')">
        <span class="dot" style="background:${tg.color}"></span>${esc(characterTagLabel(tg))}
      </div>`),
    showCreate ? `
      <div class="tags-autocomplete-item" data-create-tag="${esc(val.trim())}">
        <span class="dot" style="background:${randomTagColor()}"></span>${esc(val.trim())}
        <span class="new-hint">${t('editor_tag_create_hint')}</span>
      </div>` : ''
  ].join('');
  ac.style.display = 'block';
}

async function selectCharTag(tagId) {
  if (!isUniverseGM()) return;
  const tg = allTags.find(x => x.id === tagId);
  if (!tg || !editingTagCharId) return;
  const charId = editingTagCharId;
  if (!(manualCharTagMap[charId] || []).includes(tg.id)) {
    const { error } = await sb.from('character_tags')
      .insert({ character_id: charId, tag_id: tg.id, universe_id: currentUniverse.id, source: 'manual' });
    if (error) {
      showToast(t('toast_tag_add_error'));
      return;
    }
    await loadTagsFromDB();
    renderCharTagChips(charId);
    renderRosterFilters();
    renderList();
  }
  document.getElementById('char-tag-input').value = '';
  document.getElementById('char-tag-autocomplete').style.display = 'none';
}

function onCharTagKeydown(e) {
  if (!isUniverseGM()) return;
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const ac = document.getElementById('char-tag-autocomplete');
    const active = ac.querySelector('.tags-autocomplete-item.active');
    if (active) active.click();
    else { const v = e.target.value.trim(); if (v) addCharTag(v); }
  } else if (e.key === 'Escape') {
    document.getElementById('char-tag-autocomplete').style.display = 'none';
  }
}
