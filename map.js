// ══════════════════════════════════════════════════════════════
// Camply — Module Carte v3 (multi-cartes)
// Dépend de : supabase-client.js, map-config.js, scripts.js
// ══════════════════════════════════════════════════════════════

// ── État ──────────────────────────────────────────────────────
let currentMapKey     = null; // clé de la carte affichée
let mapMarkers        = {};   // id → marker (propres, carte courante seulement)
let mapAreas          = {};   // id → aire (propres, carte courante seulement)
let mapFollowedLayers = {};   // layerId → { layer, markers: {id→marker} }
let mapOwnLayers      = {};   // layerId → layer
let mapLayerVisibility = {};  // layerId → false when hidden in this browser
let mapActiveLayerByMapKey = {}; // map_key → layerId | null
let mapLoaded         = false;
let mapAccessByKey    = {};
let mapColorFilter = {};   // mapKey → Set des couleurs masquées
let mapAreaVisibility = {}; // mapKey → false lorsque les aires sont masquées dans ce navigateur
let mapAreaDrawing = null;  // { layerId, points, preview }
let mapAreaDraftPoints = null; // polygone terminé, en attente de son formulaire
let mapAreaDraftLayerId = null;
let mapAreaModalCtx = null; // { mode: 'add'|'edit', id? }
let mapAreaSaving = false;
let mapAreaModalColors = { fill: null, stroke: null };

// Configuration des cartes (chargée depuis public.maps, univers courant).
// Chaque entrée : { key, name, image, imageWidth, imageHeight, markerColorLabels, markerColorShapes, markerColorIcons }
let mapsConfig       = [];
let mapsConfigLoaded = false;

/** Charge (ou recharge) la liste des cartes de l'univers courant depuis la DB. */
async function _loadMapsConfig() {
  if (!currentUniverse) { mapsConfig = []; return; }
  const { data, error } = await sb.from('maps')
    .select('id, map_key, name, image_url, image_width, image_height, marker_colors, sort_order')
    .eq('universe_id', currentUniverse.id)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (error) { console.error('Erreur chargement cartes:', error); mapsConfig = []; return; }
  mapsConfig = (data || []).map(row => ({
    id:          row.id,
    key:         row.map_key,
    name:        row.name,
    image:       row.image_url,
    imageWidth:  row.image_width,
    imageHeight: row.image_height,
    markerColorLabels: Object.fromEntries((row.marker_colors || []).map(mc => [mc.color, mc.label])),
    markerColorShapes: Object.fromEntries((row.marker_colors || []).map(mc => [mc.color, mc.shape || MARKER_SHAPE_DEFAULT])),
    markerColorIcons:  Object.fromEntries((row.marker_colors || []).map(mc => [mc.color, mc.icon || ''])),
  }));
  mapsConfigLoaded = true;
}

/** Réinitialise entièrement l'état du module carte (appelé lors d'un changement d'univers, pour éviter d'afficher les cartes/marqueurs de l'univers précédent). */
function resetMapState() {
  mapMoveMode = null;
  mapMarkerMoveSaving.clear();
  _mapViewport?.classList.remove('map-marker-placement-mode');
  document.getElementById('map-move-hint')?.remove();
  currentMapKey     = null;
  mapMarkers        = {};
  mapAreas          = {};
  mapFollowedLayers = {};
  mapOwnLayers      = {};
  mapLayerVisibility = {};
  mapActiveLayerByMapKey = {};
  mapAccessByKey    = {};
  mapColorFilter    = {};
  mapAreaVisibility = {};
  mapsConfig        = [];
  mapsConfigLoaded  = false;
  mapLoaded         = false;
  _closePopup();
  document.querySelector('.map-selector-wrap')?.remove();
  // Les marqueurs et leurs libellés vivent dans #map-viewport, un nœud
  // statique de la page : sans suppression explicite ils survivent au
  // changement d'univers (visible si le nouvel univers n'a aucune carte,
  // car initMap() sort alors avant _renderAllMarkers()).
  _mapViewport?.querySelectorAll('.map-marker').forEach(el => el.remove());
  _mapCanvas?.querySelector('#map-areas-overlay')?.remove();
  _mapViewport?.classList.remove('map-area-drawing');
  const drawButton = document.getElementById('map-area-draw-btn');
  drawButton?.classList.remove('active');
  drawButton?.setAttribute('aria-pressed', 'false');
  document.getElementById('map-area-draw-hint')?.remove();
  document.getElementById('map-area-modal')?.classList.remove('open');
  mapAreaDrawing = null;
  mapAreaDraftPoints = null;
  mapAreaDraftLayerId = null;
  mapAreaModalCtx = null;
  mapAreaSaving = false;
  mapAreaModalColors = { fill: null, stroke: null };
  document.getElementById('map-labels-overlay')?.remove();
  const legendPanel = document.getElementById('map-legend-panel');
  if (legendPanel) { legendPanel.classList.remove('open'); legendPanel.innerHTML = ''; }
  const legendBtn = document.getElementById('map-legend-btn');
  if (legendBtn) { legendBtn.classList.remove('active'); legendBtn.style.display = 'none'; }
  document.getElementById('map-layers-panel')?.classList.remove('open');
  document.querySelector('.map-toolbar')?.classList.remove('layers-open');
  const layersBtn = document.getElementById('map-layers-btn');
  if (layersBtn) { layersBtn.classList.remove('active'); layersBtn.setAttribute('aria-expanded', 'false'); }
  const layersList = document.getElementById('map-layers-list');
  if (layersList) layersList.innerHTML = '';
  if (_mapCanvas) {
    _mapCanvas.querySelector('img.map-image')?.remove();
    _mapCanvas.querySelector('.map-image-error')?.remove();
  }
  _mapImage = null;
}

/** Recharge la config des cartes et met à jour l'affichage courant (appelé après un ajout/édition/suppression dans Configuration > Cartes). */
async function refreshMapsConfigAndRerender() {
  await _loadMapsConfig();
  if (currentUser) await loadAllOwnLayersFromDB();
  _recomputeMapAccess();
  if (!mapLoaded) return;
  _buildMapSelector();
  _refreshMapSelectorAccess();

  if (!mapsConfig.some(m => m.key === currentMapKey)) {
    currentMapKey = _firstAccessibleMapKey();
  }
  _closePopup();
  _mapCanvas?.querySelector('#map-areas-overlay')?.remove();
  const oldImg = _mapCanvas?.querySelector('img.map-image');
  if (oldImg) oldImg.remove();
  const oldErr = _mapCanvas?.querySelector('.map-image-error');
  if (oldErr) oldErr.remove();
  _mapImage = null;
  if (currentMapKey) {
    await loadMapMarkersFromDB();
    await loadMapAreasFromDB();
  } else {
    mapMarkers = {};
    mapAreas = {};
  }
  if (currentMapKey) _buildMapImage();
  _renderAllMarkers();
  _renderVisibilityToggle();
  _renderMapLayerPanel();
  _renderMapAccessState();
  _renderMapLegend();
}

// Transformation courante
let mapTransform = { x: 0, y: 0, scale: 1 };

// État du drag (pan)
let mapDrag = { active: false, startX: 0, startY: 0, originX: 0, originY: 0, moved: false };
let mapMoveMode = null;
let mapMarkerMoveSaving = new Set();

// Popup ouverte : { id, owned } | null
let mapOpenPopup = null;

// Modale marqueur
let mapModalCtx   = null;
let mapModalColor = null;

// Références DOM
let _mapViewport = null;
let _mapCanvas   = null;
let _mapImage    = null;

// ── Helpers config ────────────────────────────────────────────

/** Retourne la config de la carte actuellement affichée. */
function _getCurrentMapConfig() {
  const maps = mapsConfig || [];
  return maps.find(m => m.key === currentMapKey) || maps[0] || null;
}

/** Retourne la couche (layer) de l'utilisateur pour la carte courante. */
function _ownLayer() {
  const layers = _ownLayersForMap();
  if (!layers.length) return null;
  if (Object.prototype.hasOwnProperty.call(mapActiveLayerByMapKey, currentMapKey)) {
    const activeId = mapActiveLayerByMapKey[currentMapKey];
    return activeId ? layers.find(layer => layer.id === activeId) || layers.find(layer => layer.is_default) || layers[0] : null;
  }
  return layers.find(layer => layer.is_default) || layers[0];
}

function _ownLayersForMap(mapKey = currentMapKey) {
  return Object.values(mapOwnLayers || {})
    .filter(layer => _normalizeMapKey(layer.map_key) === _normalizeMapKey(mapKey))
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0)
      || Number(!!b.is_default) - Number(!!a.is_default));
}

function _layerPreferencesKey() {
  if (!currentUser?.id || !currentUniverse?.id) return null;
  return `camply.map-layer-preferences.${currentUser.id}.${currentUniverse.id}`;
}

function _loadMapLayerPreferences() {
  mapLayerVisibility = {};
  mapActiveLayerByMapKey = {};
  const key = _layerPreferencesKey();
  if (!key) return;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || '{}');
    mapLayerVisibility = saved.visibility && typeof saved.visibility === 'object' ? saved.visibility : {};
    mapActiveLayerByMapKey = saved.active && typeof saved.active === 'object' ? saved.active : {};
  } catch (_) { /* Préférences locales invalides : revenir aux valeurs par défaut. */ }
}

function _saveMapLayerPreferences() {
  const key = _layerPreferencesKey();
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify({
      visibility: mapLayerVisibility,
      active: mapActiveLayerByMapKey,
    }));
  } catch (_) { /* Le stockage local peut être désactivé par le navigateur. */ }
}

function _isLayerVisible(layerId) {
  return mapLayerVisibility[layerId] !== false;
}

function _layerDisplayName(layer) {
  return layer?.name?.trim() || (layer?.is_default ? t('map_layer_default_name') : t('map_layer_unnamed'));
}


function _normalizeMapKey(mapKey) {
  return mapKey || 'default';
}

function _getCurrentColorLabels() {
  const cfg = _getCurrentMapConfig();
  return cfg?.markerColorLabels || {};
}

function _getCurrentColorShapes() {
  const cfg = _getCurrentMapConfig();
  return cfg?.markerColorShapes || {};
}

function _getMarkerShapeForColor(color) {
  return _getCurrentColorShapes()[color] || MARKER_SHAPE_DEFAULT;
}

function _getCurrentColorIcons() {
  const cfg = _getCurrentMapConfig();
  return cfg?.markerColorIcons || {};
}

function _getMarkerIconForColor(color) {
  return _getCurrentColorIcons()[color] || '';
}

function _getHiddenColorsSet(mapKey = currentMapKey) {
  if (!mapColorFilter[mapKey]) mapColorFilter[mapKey] = new Set();
  return mapColorFilter[mapKey];
}

function _isColorVisible(color) {
  return !_getHiddenColorsSet().has(color);
}

function _areMapAreasVisible(mapKey = currentMapKey) {
  return mapAreaVisibility[mapKey] !== false;
}

function _hasMapAreasOnCurrentMap() {
  const mapKey = _normalizeMapKey(currentMapKey);
  if (Object.values(mapAreas || {}).some(area => _normalizeMapKey(area.map_key) === mapKey)) return true;
  return Object.values(mapFollowedLayers || {}).some(({ layer, areas }) =>
    _normalizeMapKey(layer?.map_key) === mapKey
      && Object.values(areas || {}).some(area => _normalizeMapKey(area.map_key) === mapKey));
}

// Couleurs réellement affichables dans la légende : uniquement
// celles qui ont un libellé non vide pour la carte courante.
function _getLegendColors() {
  const labels = _getCurrentColorLabels();
  return (MAP_CONFIG.markerColors || []).filter(c => (labels[c] || '').trim());
}

// Les aires ont leur propre palette, indépendante des libellés de marqueurs.
function _getMapAreaColors() {
  return [...new Set([...(MAP_CONFIG.markerColors || []), '#000000', '#ffffff'])];
}

function toggleMapColorFilter(color) {
  const hidden = _getHiddenColorsSet();
  if (hidden.has(color)) hidden.delete(color);
  else hidden.add(color);
  _renderAllMarkers();
}

function resetMapColorFilter() {
  _getHiddenColorsSet().clear();
  delete mapAreaVisibility[currentMapKey];
  _renderAllMarkers();
}

function toggleMapAreaVisibility() {
  const visible = !_areMapAreasVisible();
  mapAreaVisibility[currentMapKey] = visible;
  if (!visible && mapOpenPopup?.type === 'area') _closePopup();
  _renderMapAreas();
  _renderMapLegend();
}

function _renderMapLegend() {
  const panel = document.getElementById('map-legend-panel');
  const btn   = document.getElementById('map-legend-btn');
  if (!panel) return;

  const labels = _getCurrentColorLabels();
  const shapes = _getCurrentColorShapes();
  const icons  = _getCurrentColorIcons();
  const hidden = _getHiddenColorsSet();
  const colors = _getLegendColors();
  const hasAreas = _hasMapAreasOnCurrentMap();
  const areasVisible = _areMapAreasVisible();
  const hasLegendItems = colors.length > 0 || hasAreas;

  if (btn) btn.style.display = hasLegendItems ? 'flex' : 'none';

  if (!hasLegendItems) {
    panel.classList.remove('open');
    panel.innerHTML = '';
    if (btn) btn.classList.remove('active');
    return;
  }

  const anyHidden = colors.some(c => hidden.has(c)) || (hasAreas && !areasVisible);
  const areaFill = _mapAreaColor(colors[0], '#4c8bf5');
  const areaStroke = _mapAreaColor(colors[1], '#cfe2ff');

  panel.innerHTML = `
    <div class="map-legend-header">
      <div class="map-legend-title">${t('map_legend_title')}</div>
      <button class="map-legend-reset" onclick="resetMapColorFilter()"
        style="${anyHidden ? '' : 'display:none'}">${t('map_legend_reset')}</button>
    </div>
    <div class="map-legend-list">
      ${colors.map(c => `
        <div class="map-legend-item ${hidden.has(c) ? 'off' : ''}" onclick="toggleMapColorFilter('${c}')">
          <span class="map-legend-dot">${markerShapeSVG(shapes[c], c, 12, { icon: icons[c] })}</span>
          <span class="map-legend-label">${esc(labels[c])}</span>
          <span class="map-legend-check">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="11" height="11">
              <polyline points="2,8 6,12 14,4"/>
            </svg>
          </span>
        </div>`).join('')}
      ${hasAreas ? `
        <div class="map-legend-item ${areasVisible ? '' : 'off'}" onclick="toggleMapAreaVisibility()">
          <span class="map-legend-dot">
            <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M2 5 6 2 14 4 12 13 4 14Z" fill="${areaFill}" fill-opacity=".55"
                stroke="${areaStroke}" stroke-width="1.5" stroke-linejoin="round"/>
            </svg>
          </span>
          <span class="map-legend-label">${t('map_legend_areas')}</span>
          <span class="map-legend-check">
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" width="11" height="11">
              <polyline points="2,8 6,12 14,4"/>
            </svg>
          </span>
        </div>` : ''}
    </div>`;
}

// ── Libellés permanents ───────────────────────────────────────
let mapLabelsVisible = false;

function toggleMapLabels() {
  mapLabelsVisible = !mapLabelsVisible;
  if (_mapViewport) _mapViewport.classList.toggle('labels-visible', mapLabelsVisible);
  const btn = document.getElementById('map-labels-btn');
  if (btn) btn.classList.toggle('active', mapLabelsVisible);
  _renderPermanentLabels();
}

/**
 * Libellés permanents (mode "tout afficher") : un `.map-marker` a sa
 * propre position+z-index, donc son propre contexte d'empilement — le
 * libellé qu'il contient reste piégé derrière un marqueur voisin plus
 * récent dans le DOM, même à z-index égal (l'ordre du DOM tranche).
 * On rend donc les libellés permanents dans une couche à part,
 * au-dessus de TOUS les marqueurs, plutôt que nichés dans chacun.
 * (Le libellé au survol, lui, reste géré par le CSS existant :
 * un seul marqueur à la fois passe entièrement au premier plan.)
 */
function _renderPermanentLabels() {
  const existing = document.getElementById('map-labels-overlay');
  if (!mapLabelsVisible) { existing?.remove(); return; }
  if (!_mapViewport) return;

  const layer = existing || document.createElement('div');
  if (!existing) {
    layer.id = 'map-labels-overlay';
    _mapViewport.appendChild(layer);
  }

  layer.innerHTML = '';
  _mapViewport.querySelectorAll('.map-marker').forEach(markerEl => {
    const svg   = markerEl.querySelector('svg.map-marker-pin');
    const label = markerEl.querySelector('.map-marker-label');
    if (!svg || !label) return;
    const h = parseFloat(svg.getAttribute('height')) || 0;
    const offset = markerEl.classList.contains('map-marker--anchor-center') ? h / 2 : h;

    const chip = document.createElement('div');
    chip.className = 'map-permanent-label';
    chip.style.left = markerEl.style.left;
    chip.style.top  = `calc(${markerEl.style.top} - ${offset}px - 2px)`;
    chip.textContent = label.textContent;
    layer.appendChild(chip);
  });
}

function toggleMapLegendPanel() {
  const panel = document.getElementById('map-legend-panel');
  const btn   = document.getElementById('map-legend-btn');
  if (!panel) return;
  const open = panel.classList.toggle('open');
  if (btn) btn.classList.toggle('active', open);
}

function _isMarkerOnCurrentMap(marker) {
  return _normalizeMapKey(marker?.map_key) === currentMapKey;
}

function _recomputeMapAccess() {
  const keys = (mapsConfig || []).map(m => m.key);
  // Le propriétaire de l'univers a accès à toutes les cartes,
  // y compris celles dont aucune couche n'est partagée avec lui.
  const canSeeAll = currentUniverse?.role === 'owner';
  mapAccessByKey = {};

  if (canSeeAll) {
    keys.forEach(k => { mapAccessByKey[k] = true; });
    return;
  }

  const granted = new Set();
  Object.values(mapOwnLayers || {}).forEach(layer => granted.add(_normalizeMapKey(layer.map_key)));
  Object.values(mapFollowedLayers || {}).forEach(({ layer }) => {
    granted.add(_normalizeMapKey(layer?.map_key));
  });
  keys.forEach(k => { mapAccessByKey[k] = granted.has(_normalizeMapKey(k)); });
}

function _canAccessMap(mapKey = currentMapKey) {
  return !!mapAccessByKey[_normalizeMapKey(mapKey)];
}

function _firstAccessibleMapKey() {
  const maps = mapsConfig || [];
  const first = maps.find(m => _canAccessMap(m.key));
  return first?.key || null;
}

function _renderMapAccessState() {
  if (!_mapViewport) return;
  let msg = document.getElementById('map-no-access');
  if (!msg) {
    msg = document.createElement('div');
    msg.id = 'map-no-access';
    msg.className = 'map-no-access';
    _mapViewport.appendChild(msg);
  }
  msg.textContent = t('map_access_denied');
  msg.style.display = _canAccessMap() ? 'none' : 'flex';

  const markerCount = document.getElementById('map-marker-count');
  if (markerCount && !_canAccessMap()) {
    markerCount.innerHTML = ti('map_marker_count_many', { n: 0 });
  }
}

// ══════════════════════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════════════════════

async function initMap() {
  await _loadMapsConfig();
  const maps = mapsConfig || [];

  _mapViewport = document.getElementById('map-viewport');
  _mapCanvas   = document.getElementById('map-canvas');

  // Aucune carte configurée dans l'univers : on affiche le message
  // d'information plutôt qu'un viewport vide (écran noir).
  if (!maps.length) {
    _recomputeMapAccess();
    _renderMapAccessState();
    return;
  }

  if (mapLoaded) return; // déjà initialisé, les événements sont en place

  if (!currentMapKey) currentMapKey = maps[0].key;

  _loadMapLayerPreferences();

  _buildMapSelector();
  _bindMapEvents();

  await loadAllOwnLayersFromDB(); // charge aussi les couches suivies

  _recomputeMapAccess();
  const fallbackMap = _firstAccessibleMapKey();
  if (!_canAccessMap(currentMapKey) && fallbackMap) {
    currentMapKey = fallbackMap;
  }

  await loadMapMarkersFromDB();
  await loadMapAreasFromDB();
  _refreshMapSelectorAccess();
  _buildMapImage();

  _renderAllMarkers();
  _renderVisibilityToggle();
  _renderMapAccessState();
  _renderMapLegend();
  mapLoaded = true;
}

// ── Partage / navigation par lien ────────────────────────────

/** Copie un lien de partage vers la carte actuellement affichée. */
function shareMapBtn() {
  const cfg = _getCurrentMapConfig();
  if (!cfg?.id) return;
  copyUrl(buildShareUrl('map', cfg.id));
}

/** Ouvre la vue Carte sur une carte précise une fois celle-ci chargée. */
function _openMapById(mapKey, id) {
  showView('map');
  const trySwitch = () => {
    if (!mapLoaded) return false;
    if (mapKey !== currentMapKey) switchMap(mapKey);
    setHash('map', id);
    return true;
  };
  if (trySwitch()) return;
  const wait = setInterval(() => { if (trySwitch()) clearInterval(wait); }, 100);
  setTimeout(() => clearInterval(wait), 5000);
}

/** Navigue vers une carte à partir de son id (lien de partage, marqueur lié). */
function navigateToMap(id) {
  if (!id) return false;
  const known = (mapsConfig || []).find(m => m.id === id);
  if (known) { _openMapById(known.key, known.id); return true; }
  sb.from('maps')
    .select('id, map_key, name, universe_id')
    .eq('id', id).single()
    .then(async ({ data: row, error }) => {
      if (error || !row) { showToast(t('toast_map_not_found')); if (currentUniverse) showView('map'); else showUniverseScreen(); return; }
      const switched = await switchUniverseIfNeeded(row.universe_id);
      if (switched === 'not_member') { showToast(t('toast_map_not_found')); showUniverseScreen(); return; }
      if (switched) return;
      _openMapById(row.map_key, row.id);
    });
  return true;
}

// ── Sélecteur de carte ────────────────────────────────────────

function _buildMapSelector() {
  const maps = mapsConfig || [];
  if (maps.length <= 1) return; // pas de sélecteur pour une seule carte

  const toolbar = document.querySelector('.map-toolbar');
  if (!toolbar || document.getElementById('map-selector')) return;

  const wrap = document.createElement('div');
  wrap.className = 'map-selector-wrap';

  const lbl = document.createElement('span');
  lbl.className = 'map-selector-label';
  lbl.textContent = t('map_selector_label');
  wrap.appendChild(lbl);

  const sel = document.createElement('select');
  sel.id = 'map-selector';
  sel.className = 'map-selector';
  sel.addEventListener('change', () => switchMap(sel.value));

  wrap.appendChild(sel);
  toolbar.insertBefore(wrap, toolbar.firstChild);
  _refreshMapSelectorAccess();
}

function _refreshMapSelectorAccess() {
  const sel = document.getElementById('map-selector');
  if (!sel) return;
  const maps = mapsConfig || [];
  const accessibleMaps = maps.filter(m => _canAccessMap(m.key));
  const previous = currentMapKey;

  sel.innerHTML = '';
  for (const m of accessibleMaps) {
    const opt = document.createElement('option');
    opt.value = m.key;
    opt.textContent = m.name;
    sel.appendChild(opt);
  }

  if (!accessibleMaps.length) {
    sel.disabled = true;
    return;
  }

  sel.disabled = false;
  currentMapKey = accessibleMaps.some(m => m.key === previous)
    ? previous
    : accessibleMaps[0].key;
  sel.value = currentMapKey;
}

function _ensureCurrentMapImage() {
  if (!_canAccessMap()) return;
  const hasImage = !!_mapCanvas?.querySelector('img.map-image');
  if (!hasImage) _buildMapImage();
}

/** Bascule vers une autre carte. */
async function switchMap(key) {
  if (!key || key === currentMapKey) return;
  if (!_canAccessMap(key)) {
    showToast(t('map_toast_map_locked'));
    const selGuard = document.getElementById('map-selector');
    if (selGuard) selGuard.value = currentMapKey;
    return;
  }
  currentMapKey = key;
  cancelMapAreaDrawing();
  closeMapAreaModal();

  // Synchronise le sélecteur
  const sel = document.getElementById('map-selector');
  if (sel) sel.value = key;

  // Efface l'image et les marqueurs actuels
  _closePopup();
  _mapViewport.querySelectorAll('.map-marker').forEach(el => el.remove());
  const oldImg = _mapCanvas.querySelector('img.map-image');
  if (oldImg) oldImg.remove();
  const oldErr = _mapCanvas.querySelector('.map-image-error');
  if (oldErr) oldErr.remove();
  _mapCanvas.querySelector('#map-areas-overlay')?.remove();
  _mapImage = null;

  // Construit la nouvelle image
  _buildMapImage();

  // Recharge les marqueurs propres pour la nouvelle carte
  await loadMapMarkersFromDB();
  await loadMapAreasFromDB();
  _renderAllMarkers();

  _renderVisibilityToggle();
  _renderMapLayerPanel();
  _renderMapAccessState();
  _renderMapLegend();
}

// ── Construction de l'image ───────────────────────────────────

function _buildMapImage() {
  const cfg = _getCurrentMapConfig();
  if (!cfg) return;
  if (!_canAccessMap()) {
    _renderMapAccessState();
    return;
  }

  const img = document.createElement('img');
  img.id = 'map-image'; img.className = 'map-image';
  img.alt = cfg.name || t('map_selector_label'); img.draggable = false;
  img.onload = () => {
    _mapImage = img;
    _setInitialTransform();
    _renderAllMarkers();
    _updateZoomDisplay();
  };
  img.onerror = () => {
    const err = document.createElement('div');
    err.className = 'map-image-error';
    err.innerHTML = `<div class="icon">🗺️</div>
      <strong>${t('map_image_error')}</strong>
      <code>${cfg.image}</code>`;
    _mapCanvas.appendChild(err);
  };
  img.src = cfg.image;
  _mapCanvas.appendChild(img);
}

// ══════════════════════════════════════════════════════════════
// TRANSFORM — ZOOM & PAN
// ══════════════════════════════════════════════════════════════

function _setInitialTransform() {
  const cfg = _getCurrentMapConfig();
  if (!_mapViewport || !_mapImage || !cfg) return;
  const vw = _mapViewport.clientWidth, vh = _mapViewport.clientHeight;
  const iw = cfg.imageWidth, ih = cfg.imageHeight;
  let scale = MAP_CONFIG.zoomInitial === 'fit'
    ? Math.max(MAP_CONFIG.zoomMin, Math.min(MAP_CONFIG.zoomMax, Math.min(vw / iw, vh / ih) * 0.92))
    : (parseFloat(MAP_CONFIG.zoomInitial) || 1);
  mapTransform.scale = scale;
  mapTransform.x = (vw - iw * scale) / 2;
  mapTransform.y = (vh - ih * scale) / 2;
  _applyTransform();
}

function _applyTransform() {
  if (!_mapCanvas) return;
  _mapCanvas.style.transform =
    `translate(${mapTransform.x}px, ${mapTransform.y}px) scale(${mapTransform.scale})`;
  _repositionRenderedMarkers();
}

function _updateZoomDisplay() {
  const el = document.getElementById('map-zoom-value');
  if (el) el.textContent = Math.round(mapTransform.scale * 100) + '%';
}

function _clampTransform() {
  const cfg = _getCurrentMapConfig();
  if (!_mapImage || !cfg) return;
  const vw = _mapViewport.clientWidth, vh = _mapViewport.clientHeight;
  const iw = cfg.imageWidth * mapTransform.scale;
  const ih = cfg.imageHeight * mapTransform.scale;
  const m = 60;
  mapTransform.x = Math.min(vw - m, Math.max(m - iw, mapTransform.x));
  mapTransform.y = Math.min(vh - m, Math.max(m - ih, mapTransform.y));
}

function _zoomAt(cx, cy, newScale) {
  newScale = Math.max(MAP_CONFIG.zoomMin, Math.min(MAP_CONFIG.zoomMax, newScale));
  const r = newScale / mapTransform.scale;
  mapTransform.x = cx - r * (cx - mapTransform.x);
  mapTransform.y = cy - r * (cy - mapTransform.y);
  mapTransform.scale = newScale;
  _clampTransform(); _applyTransform(); _updateZoomDisplay(); _repositionPopup();
}

function mapZoomIn()    { const c = _vc(); _zoomAt(c.x, c.y, mapTransform.scale + MAP_CONFIG.zoomStep); }
function mapZoomOut()   { const c = _vc(); _zoomAt(c.x, c.y, mapTransform.scale - MAP_CONFIG.zoomStep); }
function mapZoomReset() { _setInitialTransform(); _updateZoomDisplay(); _closePopup(); }
function _vc()          { return { x: _mapViewport.clientWidth / 2, y: _mapViewport.clientHeight / 2 }; }

// viewport px → position relative image [0,1]
function _v2m(cx, cy) {
  const cfg = _getCurrentMapConfig();
  const r = _mapViewport.getBoundingClientRect();
  return {
    x: (cx - r.left - mapTransform.x) / mapTransform.scale / cfg.imageWidth,
    y: (cy - r.top  - mapTransform.y) / mapTransform.scale / cfg.imageHeight,
  };
}
// position relative [0,1] → coordonnées canvas px
function _m2c(rx, ry) {
  const cfg = _getCurrentMapConfig();
  return { x: rx * cfg.imageWidth, y: ry * cfg.imageHeight };
}

// ══════════════════════════════════════════════════════════════
// EVENTS
// ══════════════════════════════════════════════════════════════

function _bindMapEvents() {
  const vp = _mapViewport;

  vp.addEventListener('click', e => {
    if (mapAreaDrawing) {
      if (e.target.closest('#map-area-draw-hint')) return;
      e.preventDefault();
      e.stopPropagation();
      _addMapAreaPoint(e.clientX, e.clientY);
      return;
    }
    if (!mapMoveMode || e.target.closest('#map-move-hint')) return;
    e.preventDefault();
    e.stopPropagation();
    _placeMapMarkerAt(mapMoveMode.markerId, e.clientX, e.clientY);
  });

  vp.addEventListener('wheel', e => {
    if (!_canAccessMap()) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    _zoomAt(e.clientX - r.left, e.clientY - r.top,
            mapTransform.scale * (e.deltaY < 0 ? 1.1 : 0.9));
  }, { passive: false });

  let _pinch = null;
  vp.addEventListener('touchstart', e => {
    if (mapAreaDrawing && e.target.closest('#map-area-draw-hint')) { _pinch = null; return; }
    if (mapAreaDrawing) { _pinch = null; return; }
    if (mapMoveMode) return;
    if (e.touches.length === 2) _pinch = _pinchDist(e);
  }, { passive: true });
  vp.addEventListener('touchmove', e => {
    if (mapAreaDrawing) { _pinch = null; return; }
    if (mapMoveMode) { e.preventDefault(); return; }
    if (e.touches.length === 2 && _pinch !== null) {
      const d = _pinchDist(e), rect = vp.getBoundingClientRect();
      const cx = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const cy = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      _zoomAt(cx, cy, mapTransform.scale * (d / _pinch));
      _pinch = d; e.preventDefault();
    }
  }, { passive: false });
  vp.addEventListener('touchend', () => { _pinch = null; });

  vp.addEventListener('mousedown', e => {
    if (!_canAccessMap()) return;
    if (e.target.closest('#map-area-draw-hint')) return;
    if (mapAreaDrawing) { e.preventDefault(); return; }
    if (mapMoveMode) { e.preventDefault(); return; }
    const popup = document.getElementById('map-popup');
    if (popup && !popup.contains(e.target)) _closePopup();
    if (e.shiftKey && e.button === 0) {
      e.preventDefault();
      const pos = _v2m(e.clientX, e.clientY);
      openMapMarkerModal('add', pos.x, pos.y);
      return;
    }
    if (e.button === 0) {
      Object.assign(mapDrag, {
        active: true, moved: false,
        startX: e.clientX, startY: e.clientY,
        originX: mapTransform.x, originY: mapTransform.y,
      });
    }
  });

  window.addEventListener('mousemove', e => {
    if (mapDrag.active) {
      const dx = e.clientX - mapDrag.startX, dy = e.clientY - mapDrag.startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) mapDrag.moved = true;
      mapTransform.x = mapDrag.originX + dx;
      mapTransform.y = mapDrag.originY + dy;
      _clampTransform(); _applyTransform(); _repositionPopup();
    }
    if (mapAreaDrawing) {
      const preview = _clampMapAreaPoint(_v2m(e.clientX, e.clientY));
      mapAreaDrawing.preview = [preview.x, preview.y];
      _renderMapAreas();
    }
  });
  window.addEventListener('mouseup', () => { mapDrag.active = false; });

  let _touch = null;
  let _longPressTimer = null;
  const LONG_PRESS_MS = 700;
  const LONG_PRESS_MOVE_TOLERANCE = 10;

  function _clearLongPress() {
    clearTimeout(_longPressTimer);
    _longPressTimer = null;
  }

  vp.addEventListener('touchstart', e => {
    if (mapAreaDrawing && e.target.closest('#map-area-draw-hint')) {
      _touch = null;
      _clearLongPress();
      return;
    }
    if (mapAreaDrawing) {
      const touch = e.touches.length === 1 ? e.touches[0] : null;
      _touch = touch ? { x: touch.clientX, y: touch.clientY, lastX: touch.clientX, lastY: touch.clientY, areaDrawing: true } : null;
      _clearLongPress();
      e.preventDefault();
      return;
    }
    if (mapMoveMode) {
      _touch = null;
      _clearLongPress();
      return;
    }
    if (e.touches.length !== 1) {
      // Un deuxième doigt se pose : c'est un pinch, jamais un appui long
      _touch = null;
      _clearLongPress();
      return;
    }
    const { clientX: x, clientY: y } = e.touches[0];
    _touch = { x, y, lastX: x, lastY: y, ox: mapTransform.x, oy: mapTransform.y };
    _clearLongPress();
    if (_canAccessMap()) {
      _longPressTimer = setTimeout(() => {
        _longPressTimer = null;
        // Filet de sécurité si un touchmove n'a pas été délivré :
        // le doigt doit être resté quasi immobile pendant tout le délai
        if (!_touch ||
            Math.abs(_touch.lastX - _touch.x) > LONG_PRESS_MOVE_TOLERANCE ||
            Math.abs(_touch.lastY - _touch.y) > LONG_PRESS_MOVE_TOLERANCE) return;
        _touch = null; // annule le pan en cours : c'était un appui long
        if (navigator.vibrate) navigator.vibrate(15);
        const popup = document.getElementById('map-popup');
        if (popup) _closePopup();
        const pos = _v2m(x, y);
        openMapMarkerModal('add', pos.x, pos.y);
      }, LONG_PRESS_MS);
    }
  }, { passive: false });
  vp.addEventListener('touchmove', e => {
    if (mapAreaDrawing) {
      if (e.target.closest('#map-area-draw-hint')) return;
      if (e.touches.length !== 1) _touch = null;
      if (_touch?.areaDrawing && e.touches.length === 1) {
        _touch.lastX = e.touches[0].clientX;
        _touch.lastY = e.touches[0].clientY;
      }
      e.preventDefault();
      return;
    }
    if (!_canAccessMap()) return;
    if (mapMoveMode) { e.preventDefault(); return; }
    if (e.touches.length !== 1) {
      _clearLongPress();
      return;
    }
    if (_touch) {
      _touch.lastX = e.touches[0].clientX;
      _touch.lastY = e.touches[0].clientY;
      if (_longPressTimer &&
          (Math.abs(_touch.lastX - _touch.x) > LONG_PRESS_MOVE_TOLERANCE ||
           Math.abs(_touch.lastY - _touch.y) > LONG_PRESS_MOVE_TOLERANCE)) {
        _clearLongPress();
      }
      e.preventDefault();
      mapTransform.x = _touch.ox + _touch.lastX - _touch.x;
      mapTransform.y = _touch.oy + _touch.lastY - _touch.y;
      _clampTransform(); _applyTransform();
    }
  }, { passive: false });
  vp.addEventListener('touchend', () => {
    if (mapAreaDrawing && _touch?.areaDrawing
      && Math.abs(_touch.lastX - _touch.x) <= LONG_PRESS_MOVE_TOLERANCE
      && Math.abs(_touch.lastY - _touch.y) <= LONG_PRESS_MOVE_TOLERANCE) {
      _addMapAreaPoint(_touch.lastX, _touch.lastY);
    }
    _touch = null;
    _clearLongPress();
  });

  window.addEventListener('resize', () => {
    if (mapLoaded) { _clampTransform(); _applyTransform(); }
  });

  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && mapMoveMode) cancelMapMarkerPlacement();
    if (e.key === 'Escape' && mapAreaDrawing) cancelMapAreaDrawing();
    if ((e.key === 'Backspace' || e.key === 'Delete') && mapAreaDrawing) {
      e.preventDefault();
      undoMapAreaPoint();
    }
  });
}

function _pinchDist(e) {
  const dx = e.touches[0].clientX - e.touches[1].clientX;
  const dy = e.touches[0].clientY - e.touches[1].clientY;
  return Math.sqrt(dx * dx + dy * dy);
}

// ══════════════════════════════════════════════════════════════
// DB — MARQUEURS PROPRES
// ══════════════════════════════════════════════════════════════

/** Charge les marqueurs de l'utilisateur pour la carte courante uniquement. */
async function loadMapMarkersFromDB() {
  if (!currentUser) return;
  if (!_canAccessMap()) {
    mapMarkers = {};
    return;
  }
  const { data, error } = await sb.from('map_markers')
    .select('id, x, y, name, description, color, map_key, map_layer_id, linked_type, linked_id')
    .eq('user_id', currentUser.id)
    .eq('map_key', currentMapKey)
    .eq('universe_id', currentUniverse.id)
    .order('created_at', { ascending: true });
  mapMarkers = {};
  if (error) { console.error('Erreur marqueurs:', error); return; }
  (data || []).forEach(m => { mapMarkers[m.id] = { ...m, map_key: _normalizeMapKey(m.map_key) }; });
  _renderMapLayerPanel();
}

/** Retrouve un marqueur (propre ou dans une couche suivie) et son store d'origine. */
function _findMarkerContext(markerId) {
  if (mapMarkers[markerId]) {
    return { marker: mapMarkers[markerId], own: true, layer: mapOwnLayers[mapMarkers[markerId].map_layer_id] };
  }
  for (const entry of Object.values(mapFollowedLayers)) {
    if (entry.markers[markerId]) return { marker: entry.markers[markerId], own: false, followedEntry: entry };
  }
  return null;
}

async function _saveMarkerToDB(payload, ctx) {
  if (ctx.mode === 'add') {
    const layer = _ownLayer();
    if (!layer) { showToast(t('map_layer_select_for_markers')); return false; }
    const { data, error } = await sb.from('map_markers')
      .insert({ ...payload, map_layer_id: layer.id, user_id: currentUser.id, map_key: currentMapKey, universe_id: currentUniverse.id })
      .select('id, x, y, name, description, color, map_key, map_layer_id, linked_type, linked_id').single();
    if (error) { showToast(t('map_toast_error')); return false; }
    mapMarkers[data.id] = data;
    _renderMarker(data, true);
    _updateMarkerCount();
    _renderPermanentLabels();
    showToast(t('map_toast_added'));
    return true;
  } else {
    // Un MJ peut éditer un marqueur d'une couche suivie qui lui est
    // partagée : on retrouve alors son store d'origine pour ne pas le
    // faire apparaître comme un marqueur possédé.
    const existing = _findMarkerContext(ctx.id);
    const { data, error } = await sb.from('map_markers')
      .update(payload).eq('id', ctx.id).eq('universe_id', currentUniverse.id)
      .select('id, x, y, name, description, color, map_key, map_layer_id, linked_type, linked_id').single();
    if (error) {
      if (ctx?.restoreMarkerOnError && existing?.marker) {
        _refreshMarkerDOM(existing.marker);
        _renderPermanentLabels();
      }
      showToast(t('map_toast_error'));
      return false;
    }
    if (existing && !existing.own) {
      existing.followedEntry.markers[data.id] = data;
    } else {
      mapMarkers[data.id] = data;
    }
    _refreshMarkerDOM(data);
    _renderPermanentLabels();
    showToast(ctx?.successMessage || t('map_toast_saved'));
    return true;
  }
}

async function deleteMapMarker(id) {
  if (!confirm(t('map_confirm_delete_marker'))) return;
  const { error } = await sb.from('map_markers').delete().eq('id', id).eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('map_toast_error')); return; }
  delete mapMarkers[id];
  for (const entry of Object.values(mapFollowedLayers)) delete entry.markers[id];
  document.getElementById('marker-' + id)?.remove();
  _updateMarkerCount();
  _renderPermanentLabels();
  _closePopup();
  showToast(t('map_toast_deleted'));
}

// ══════════════════════════════════════════════════════════════
// DB — AIRES
// ══════════════════════════════════════════════════════════════

const MAP_AREA_SELECT = 'id, user_id, universe_id, map_key, map_layer_id, name, description, points, fill_color, stroke_color, stroke_style, fill_opacity, linked_type, linked_id, created_at, updated_at';

async function loadMapAreasFromDB() {
  if (!currentUser) return;
  if (!_canAccessMap()) { mapAreas = {}; return; }
  const { data, error } = await sb.from('map_areas')
    .select(MAP_AREA_SELECT)
    .eq('user_id', currentUser.id)
    .eq('map_key', currentMapKey)
    .eq('universe_id', currentUniverse.id)
    .order('created_at', { ascending: true });
  mapAreas = {};
  if (error) { console.error('Erreur de chargement des aires:', error); return; }
  (data || []).forEach(area => { mapAreas[area.id] = { ...area, map_key: _normalizeMapKey(area.map_key) }; });
  _renderMapLayerPanel();
}

function _findMapAreaContext(areaId) {
  if (mapAreas[areaId]) {
    return { area: mapAreas[areaId], own: true, layer: mapOwnLayers[mapAreas[areaId].map_layer_id] };
  }
  for (const entry of Object.values(mapFollowedLayers)) {
    if (entry.areas?.[areaId]) return { area: entry.areas[areaId], own: false, followedEntry: entry };
  }
  return null;
}

function _canEditMapArea(areaId) {
  const context = _findMapAreaContext(areaId);
  return !!context && _canAccessMap() && (context.own || isUniverseGM());
}

async function _saveMapAreaToDB(payload) {
  const ctx = mapAreaModalCtx;
  if (!ctx || !currentUser || !_canAccessMap()) return false;
  if (ctx.mode === 'add') {
    const layer = mapOwnLayers[mapAreaDraftLayerId] || _ownLayer();
    if (!layer) { showToast(t('map_layer_select_for_items')); return false; }
    const { data, error } = await sb.from('map_areas')
      .insert({
        ...payload,
        points: mapAreaDraftPoints,
        map_layer_id: layer.id,
        user_id: currentUser.id,
        map_key: currentMapKey,
        universe_id: currentUniverse.id,
      })
      .select(MAP_AREA_SELECT).single();
    if (error) { console.error('Erreur de sauvegarde de l’aire:', error); showToast(t('map_toast_error')); return false; }
    mapAreas[data.id] = { ...data, map_key: _normalizeMapKey(data.map_key) };
    mapAreaDraftPoints = null;
    mapAreaDraftLayerId = null;
    showToast(t('map_area_toast_added'));
  } else {
    const existing = _findMapAreaContext(ctx.id);
    if (!existing || !_canEditMapArea(ctx.id)) return false;
    const { data, error } = await sb.from('map_areas')
      .update(payload).eq('id', ctx.id).eq('universe_id', currentUniverse.id)
      .select(MAP_AREA_SELECT).single();
    if (error) { console.error('Erreur de modification de l’aire:', error); showToast(t('map_toast_error')); return false; }
    if (existing.own) mapAreas[data.id] = { ...data, map_key: _normalizeMapKey(data.map_key) };
    else existing.followedEntry.areas[data.id] = { ...data, map_key: _normalizeMapKey(data.map_key) };
    showToast(t('map_area_toast_saved'));
  }
  _renderAllMarkers();
  return true;
}

async function deleteMapArea(areaId) {
  if (!_canEditMapArea(areaId) || !confirm(t('map_area_confirm_delete'))) return;
  const { error } = await sb.from('map_areas').delete()
    .eq('id', areaId).eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('map_toast_error')); return; }
  delete mapAreas[areaId];
  for (const entry of Object.values(mapFollowedLayers)) {
    if (entry.areas) delete entry.areas[areaId];
  }
  _closePopup();
  closeMapAreaModal();
  _renderAllMarkers();
  showToast(t('map_area_toast_deleted'));
}

// ══════════════════════════════════════════════════════════════
// DB — COUCHES PROPRES (une par carte)
// ══════════════════════════════════════════════════════════════

/** Charge toutes les couches (propres + partagées via campagne), toutes cartes confondues. */
async function loadAllOwnLayersFromDB() {
  if (!currentUser) return;
  const loadLayers = async () => {
    const { data, error } = await sb.from('map_layers')
      .select('id, name, is_default, sort_order, is_public, user_id, map_key, universe_id')
      .eq('universe_id', currentUniverse.id);
    if (error) { console.error('Erreur chargement couches:', error); return null; }
    return data || [];
  };

  let layers = await loadLayers();
  if (!layers) return;
  const ownerIds = [...new Set(layers.filter(l => l.user_id !== currentUser.id).map(l => l.user_id))];
  let ownerMap = {};
  if (ownerIds.length) {
    const { data: profiles } = await sb.from('profiles').select('id, username').in('id', ownerIds);
    (profiles || []).forEach(p => { ownerMap[p.id] = p.username; });
  }

  const rebuildLayerStores = rows => {
    mapOwnLayers = {};
    mapFollowedLayers = {};
    for (const layer of rows) {
      if (layer.user_id === currentUser.id) mapOwnLayers[layer.id] = layer;
      else mapFollowedLayers[layer.id] = {
        layer: { ...layer, _owner_name: ownerMap[layer.user_id] || '?' },
        markers: {},
        areas: {},
      };
    }
  };

  rebuildLayerStores(layers);
  _recomputeMapAccess();

  // Crée sans action manuelle la couche personnelle pour chaque carte
  // accessible qui n'en possède pas encore.
  const missingDefaults = (mapsConfig || []).filter(map =>
    _canAccessMap(map.key) && !_ownLayersForMap(map.key).some(layer => layer.is_default)
  );
  if (missingDefaults.length) {
    const { error: insertError } = await sb.from('map_layers').insert(missingDefaults.map((map, index) => ({
      user_id: currentUser.id,
      universe_id: currentUniverse.id,
      map_key: map.key,
      name: '',
      is_default: true,
      is_public: false,
      sort_order: index,
    })));
    if (insertError && insertError.code !== '23505') console.error('Erreur création des couches par défaut:', insertError);
    layers = await loadLayers();
    if (!layers) return;
    rebuildLayerStores(layers);
  }

  const followedIds = Object.keys(mapFollowedLayers);
  if (followedIds.length) {
    const [{ data: markers, error: markerError }, { data: areas, error: areaError }] = await Promise.all([
      sb.from('map_markers')
      .select('id, x, y, name, description, color, map_key, map_layer_id, user_id, linked_type, linked_id')
      .eq('universe_id', currentUniverse.id)
      .in('map_layer_id', followedIds),
      sb.from('map_areas').select(MAP_AREA_SELECT)
        .eq('universe_id', currentUniverse.id).in('map_layer_id', followedIds),
    ]);
    if (markerError) console.error('Erreur chargement des marqueurs partagés:', markerError);
    (markers || []).forEach(marker => {
      const entry = mapFollowedLayers[marker.map_layer_id];
      if (entry) entry.markers[marker.id] = { ...marker, map_key: _normalizeMapKey(marker.map_key) };
    });
    if (areaError) console.error('Erreur chargement des aires partagées:', areaError);
    (areas || []).forEach(area => {
      const entry = mapFollowedLayers[area.map_layer_id];
      if (entry) entry.areas[area.id] = { ...area, map_key: _normalizeMapKey(area.map_key) };
    });
  }
  _recomputeMapAccess();
  _renderMapLayerPanel();
}

async function toggleMapLayerPublic() {
  const layer = _ownLayer();
  if (!layer) { showToast(t('map_layer_select_for_markers')); return; }
  const pub     = !layer.is_public;
  const payload = { is_public: pub };
  const { data, error } = await sb.from('map_layers')
    .update(payload).eq('id', layer.id).eq('universe_id', currentUniverse.id)
    .select('id, name, is_default, sort_order, is_public, user_id, map_key, universe_id').single();
  if (error) { showToast(t('map_toast_error')); return; }
  mapOwnLayers[data.id] = data;
  _renderVisibilityToggle();
  _renderMapLayerPanel();
  _recomputeMapAccess();
  _refreshMapSelectorAccess();
  showToast(pub ? t('map_toast_now_public') : t('map_toast_now_private'));
  _ensureCurrentMapImage();
  _renderMapAccessState();
  _renderAllMarkers();
}

/** Précharge les couches carte (propres + partagées) même hors vue Carte. */
async function ensureMapLayersCacheLoaded() {
  await loadAllOwnLayersFromDB();
}

function toggleMapLayersPanel() {
  const panel = document.getElementById('map-layers-panel');
  const button = document.getElementById('map-layers-btn');
  if (!panel) return;
  const open = panel.classList.toggle('open');
  document.querySelector('.map-toolbar')?.classList.toggle('layers-open', open);
  if (button) button.classList.toggle('active', open);
  if (button) button.setAttribute('aria-expanded', String(open));
}

function _renderMapLayerPanel() {
  const list = document.getElementById('map-layers-list');
  if (!list) return;
  const own = _ownLayersForMap();
  const followed = Object.values(mapFollowedLayers || {})
    .filter(({ layer }) => _normalizeMapKey(layer.map_key) === _normalizeMapKey(currentMapKey))
    .sort((a, b) => Number(a.layer.sort_order || 0) - Number(b.layer.sort_order || 0));
  const active = _ownLayer();
  const rows = [
    ...followed.map(({ layer, markers, areas }) => ({ layer, markers, areas, own: false })),
    ...own.map(layer => ({
      layer,
      markers: Object.values(mapMarkers || {}).filter(marker => marker.map_layer_id === layer.id),
      areas: Object.values(mapAreas || {}).filter(area => area.map_layer_id === layer.id),
      own: true,
    })),
  ];

  if (!rows.length) {
    list.innerHTML = `<div class="map-layers-empty">${t('map_layers_empty')}</div>`;
    return;
  }

  list.innerHTML = rows.map(({ layer, markers, areas, own: isOwn }) => {
    const isActive = isOwn && active?.id === layer.id;
    const owner = isOwn ? t('map_layer_you') : `${t('followed_owner_prefix')}${esc(layer._owner_name || '?')}`;
    const markerCount = Object.values(markers || {}).filter(marker => _isMarkerOnCurrentMap(marker)).length;
    const areaCount = Object.values(areas || {}).filter(area => _normalizeMapKey(area.map_key) === _normalizeMapKey(currentMapKey)).length;
    return `
      <div class="map-layer-row${isActive ? ' selected' : ''}${_isLayerVisible(layer.id) ? '' : ' hidden'}">
        <label class="map-layer-row-main">
          <input type="checkbox" ${_isLayerVisible(layer.id) ? 'checked' : ''}
            aria-label="${esc(ti('map_layer_toggle_visibility', { name: _layerDisplayName(layer) }))}"
            onchange="setMapLayerVisible('${layer.id}', this.checked)">
          <span class="map-layer-row-copy">
            <span class="map-layer-row-title">${esc(_layerDisplayName(layer))}</span>
            <span class="map-layer-row-meta">${owner} · ${ti('map_layer_item_counts', { markers: markerCount, areas: areaCount })}</span>
          </span>
        </label>
        <div class="map-layer-row-actions">
          ${isOwn ? `<button type="button" class="map-layer-use-btn${isActive ? ' active' : ''}"
            onclick="selectActiveMapLayer('${layer.id}')">${t(isActive ? 'map_layer_active' : 'map_layer_use')}</button>` : ''}
          ${isOwn ? `<button type="button" class="map-layer-icon-btn" title="${esc(t('map_layer_rename'))}"
            aria-label="${esc(t('map_layer_rename'))}" onclick="renameMapLayer('${layer.id}')">✎</button>` : ''}
          ${isOwn && !layer.is_default ? `<button type="button" class="map-layer-icon-btn danger" title="${esc(t('map_layer_delete'))}"
            aria-label="${esc(t('map_layer_delete'))}" onclick="deleteMapLayer('${layer.id}')">×</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

function setMapLayerVisible(layerId, visible) {
  mapLayerVisibility[layerId] = !!visible;
  const active = _ownLayer();
  if (!visible && active?.id === layerId) {
    const fallback = _ownLayersForMap().find(layer => layer.id !== layerId && _isLayerVisible(layer.id));
    mapActiveLayerByMapKey[currentMapKey] = fallback?.id || null;
  } else if (visible && !active && mapOwnLayers[layerId]) {
    mapActiveLayerByMapKey[currentMapKey] = layerId;
  }
  _saveMapLayerPreferences();
  if (!visible && mapOpenPopup) {
    if (mapOpenPopup.type === 'area') {
      const context = _findMapAreaContext(mapOpenPopup.id);
      if (context?.area?.map_layer_id === layerId) _closePopup();
    } else {
      const context = _findMarkerContext(mapOpenPopup.id);
      if (context?.marker?.map_layer_id === layerId) _closePopup();
    }
  }
  _renderAllMarkers();
  _renderMapLayerPanel();
  _renderVisibilityToggle();
}

function selectActiveMapLayer(layerId) {
  const layer = mapOwnLayers[layerId];
  if (!layer || _normalizeMapKey(layer.map_key) !== _normalizeMapKey(currentMapKey)) return;
  mapLayerVisibility[layerId] = true;
  mapActiveLayerByMapKey[currentMapKey] = layerId;
  _saveMapLayerPreferences();
  _renderAllMarkers();
  _renderMapLayerPanel();
  _renderVisibilityToggle();
}

async function createMapLayerFromForm(event) {
  event?.preventDefault();
  if (!currentUser || !_canAccessMap()) return;
  const input = document.getElementById('map-layer-name-input');
  const name = input?.value.trim() || '';
  if (!name) { input?.focus(); return; }
  if (name.length > 80) { showToast(t('map_layer_name_too_long')); return; }
  if (_ownLayersForMap().some(layer => _layerDisplayName(layer).toLocaleLowerCase() === name.toLocaleLowerCase())) {
    showToast(t('map_layer_name_exists'));
    input.focus();
    return;
  }

  const sortOrder = _ownLayersForMap().reduce((max, layer) => Math.max(max, Number(layer.sort_order || 0)), -1) + 1;
  const { data, error } = await sb.from('map_layers').insert({
    user_id: currentUser.id,
    universe_id: currentUniverse.id,
    map_key: currentMapKey,
    name,
    is_default: false,
    is_public: false,
    sort_order: sortOrder,
  }).select('id, name, is_default, sort_order, is_public, user_id, map_key, universe_id').single();
  if (error) { showToast(t('map_toast_error')); return; }

  mapOwnLayers[data.id] = data;
  mapLayerVisibility[data.id] = true;
  mapActiveLayerByMapKey[currentMapKey] = data.id;
  _saveMapLayerPreferences();
  if (input) input.value = '';
  _renderAllMarkers();
  _renderMapLayerPanel();
  _renderVisibilityToggle();
  showToast(t('map_layer_created'));
}

async function renameMapLayer(layerId) {
  const layer = mapOwnLayers[layerId];
  if (!layer) return;
  const suggested = _layerDisplayName(layer);
  const name = prompt(t('map_layer_rename_prompt'), suggested)?.trim();
  if (!name || name === (layer.name || '').trim()) return;
  if (name.length > 80) { showToast(t('map_layer_name_too_long')); return; }
  if (_ownLayersForMap(layer.map_key).some(other => other.id !== layerId
    && _layerDisplayName(other).toLocaleLowerCase() === name.toLocaleLowerCase())) {
    showToast(t('map_layer_name_exists'));
    return;
  }
  const { data, error } = await sb.from('map_layers').update({ name })
    .eq('id', layerId).eq('universe_id', currentUniverse.id)
    .select('id, name, is_default, sort_order, is_public, user_id, map_key, universe_id').single();
  if (error) { showToast(t('map_toast_error')); return; }
  mapOwnLayers[layerId] = data;
  _renderMapLayerPanel();
  _renderVisibilityToggle();
}

async function deleteMapLayer(layerId) {
  const layer = mapOwnLayers[layerId];
  if (!layer || layer.is_default) return;
  if (!confirm(ti('map_layer_delete_confirm', { name: _layerDisplayName(layer) }))) return;
  const { error } = await sb.from('map_layers').delete()
    .eq('id', layerId).eq('user_id', currentUser.id).eq('universe_id', currentUniverse.id);
  if (error) { showToast(t('map_toast_error')); return; }

  delete mapOwnLayers[layerId];
  delete mapLayerVisibility[layerId];
  for (const [markerId, marker] of Object.entries(mapMarkers)) {
    if (marker.map_layer_id === layerId) delete mapMarkers[markerId];
  }
  for (const [areaId, area] of Object.entries(mapAreas)) {
    if (area.map_layer_id === layerId) delete mapAreas[areaId];
  }
  if (mapActiveLayerByMapKey[currentMapKey] === layerId) delete mapActiveLayerByMapKey[currentMapKey];
  _saveMapLayerPreferences();
  _closePopup();
  _renderAllMarkers();
  _renderMapLayerPanel();
  _renderVisibilityToggle();
}

// ══════════════════════════════════════════════════════════════
// RENDU — MARQUEURS
// ══════════════════════════════════════════════════════════════

function _renderAllMarkers() {
  if (!_mapCanvas || !_mapViewport) return;
  if (mapMoveMode) cancelMapMarkerPlacement();
  _mapViewport.querySelectorAll('.map-marker').forEach(el => el.remove());
  _renderMapAccessState();
  if (!_canAccessMap()) { _renderMapAreas(); _renderMapLegend(); return; }

  // Les couches partagées sont rendues dessous les couches personnelles.
  const canEditShared = isUniverseGM();
  Object.values(mapFollowedLayers).forEach(({ layer, markers }) => {
    if (_normalizeMapKey(layer.map_key) !== currentMapKey || !_isLayerVisible(layer.id)) return;
    Object.values(markers)
      .filter(m => _isMarkerOnCurrentMap(m))
      .forEach(m => _renderMarker(m, canEditShared));
  });

  Object.values(mapMarkers)
    .filter(m => _isMarkerOnCurrentMap(m) && _isLayerVisible(m.map_layer_id))
    .sort((a, b) => Number(mapOwnLayers[a.map_layer_id]?.sort_order || 0) - Number(mapOwnLayers[b.map_layer_id]?.sort_order || 0))
    .forEach(m => _renderMarker(m, true));
  _renderMapAreas();
  _updateMarkerCount();
  _renderPermanentLabels();
  _renderMapLayerPanel();
  _renderMapLegend();
}

const MAP_AREA_SVG_NS = 'http://www.w3.org/2000/svg';

function _ensureMapAreasOverlay() {
  const cfg = _getCurrentMapConfig();
  if (!_mapCanvas || !cfg?.imageWidth || !cfg?.imageHeight) return null;
  let svg = _mapCanvas.querySelector('#map-areas-overlay');
  if (!svg) {
    svg = document.createElementNS(MAP_AREA_SVG_NS, 'svg');
    svg.id = 'map-areas-overlay';
    svg.setAttribute('class', 'map-areas-overlay');
    _mapCanvas.appendChild(svg);
  }
  svg.setAttribute('viewBox', `0 0 ${cfg.imageWidth} ${cfg.imageHeight}`);
  svg.setAttribute('width', String(cfg.imageWidth));
  svg.setAttribute('height', String(cfg.imageHeight));
  return svg;
}

function _validMapAreaPoints(points) {
  return Array.isArray(points) && points.length >= 3 && points.length <= 300
    && points.every(point => Array.isArray(point) && point.length === 2
      && Number.isFinite(Number(point[0])) && Number(point[0]) >= 0 && Number(point[0]) <= 1
      && Number.isFinite(Number(point[1])) && Number(point[1]) >= 0 && Number(point[1]) <= 1);
}

function _mapAreaColor(value, fallback) {
  return /^#[0-9a-f]{6}$/i.test(String(value || '')) ? value : fallback;
}

function _normalizeMapAreaStrokeStyle(value) {
  return ['none', 'dotted', 'dashed', 'solid'].includes(value) ? value : 'solid';
}

function _setMapAreaStroke(path, color, style) {
  const normalizedStyle = _normalizeMapAreaStrokeStyle(style);
  path.setAttribute('stroke', normalizedStyle === 'none' ? 'none' : color);
  path.setAttribute('stroke-width', '2.5');
  path.removeAttribute('stroke-dasharray');
  path.removeAttribute('stroke-linecap');
  if (normalizedStyle === 'dotted') {
    path.setAttribute('stroke-dasharray', '0 6');
    path.setAttribute('stroke-linecap', 'round');
  } else if (normalizedStyle === 'dashed') {
    path.setAttribute('stroke-dasharray', '8 5');
  }
}

function _mapAreaOpacity(value, fallback = 0.25) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function _mapAreaSvgPath(points, close = true) {
  const cfg = _getCurrentMapConfig();
  if (!cfg || !Array.isArray(points) || !points.length) return '';
  const commands = points.map((point, index) => {
    const x = (Number(point[0]) * cfg.imageWidth).toFixed(2);
    const y = (Number(point[1]) * cfg.imageHeight).toFixed(2);
    return `${index ? 'L' : 'M'} ${x} ${y}`;
  });
  return commands.join(' ') + (close ? ' Z' : '');
}

function _renderMapAreas() {
  const svg = _ensureMapAreasOverlay();
  if (!svg) return;
  svg.replaceChildren();
  if (!_canAccessMap()) return;

  const areaEntries = [];
  const areaLabels = [];
  if (_areMapAreasVisible()) {
    Object.values(mapFollowedLayers).forEach(({ layer, areas }) => {
      if (_normalizeMapKey(layer.map_key) !== _normalizeMapKey(currentMapKey) || !_isLayerVisible(layer.id)) return;
      Object.values(areas || {}).forEach(area => areaEntries.push({ area, layer }));
    });
    Object.values(mapAreas).forEach(area => {
      const layer = mapOwnLayers[area.map_layer_id];
      if (!_isLayerVisible(area.map_layer_id)) return;
      areaEntries.push({ area, layer });
    });
    areaEntries.sort((a, b) => Number(a.layer?.sort_order || 0) - Number(b.layer?.sort_order || 0));
  }

  for (const { area } of areaEntries) {
    if (_normalizeMapKey(area.map_key) !== _normalizeMapKey(currentMapKey) || !_validMapAreaPoints(area.points)) continue;
    const editing = mapAreaModalCtx?.mode === 'edit' && mapAreaModalCtx.id === area.id;
    const fillColor = _mapAreaColor(editing ? mapAreaModalColors.fill : area.fill_color, '#4c8bf5');
    const strokeColor = _mapAreaColor(editing ? mapAreaModalColors.stroke : area.stroke_color, '#cfe2ff');
    const strokeStyle = editing
      ? document.getElementById('map-area-stroke-style')?.value
      : area.stroke_style;
    const fillOpacity = editing
      ? _mapAreaOpacity(Number(document.getElementById('map-area-opacity')?.value) / 100)
      : _mapAreaOpacity(area.fill_opacity);
    const path = document.createElementNS(MAP_AREA_SVG_NS, 'path');
    path.setAttribute('d', _mapAreaSvgPath(area.points));
    path.setAttribute('fill', fillColor);
    path.setAttribute('fill-opacity', String(fillOpacity));
    _setMapAreaStroke(path, strokeColor, strokeStyle);
    path.setAttribute('stroke-linejoin', 'round');
    path.setAttribute('vector-effect', 'non-scaling-stroke');
    path.setAttribute('class', 'map-area-shape');
    path.dataset.areaId = area.id;
    const areaName = editing ? document.getElementById('map-area-name')?.value : area.name;
    path.setAttribute('aria-label', areaName || t('map_area_unnamed'));
    path.addEventListener('click', e => {
      if (mapAreaDrawing) return;
      e.stopPropagation();
      if (mapDrag.moved) return;
      _openMapAreaPopup(area.id);
    });
    svg.appendChild(path);

    if (areaName?.trim()) {
      const cfg = _getCurrentMapConfig();
      const center = area.points.reduce((acc, point) => ({ x: acc.x + Number(point[0]), y: acc.y + Number(point[1]) }), { x: 0, y: 0 });
      const label = document.createElementNS(MAP_AREA_SVG_NS, 'text');
      label.setAttribute('x', String(center.x / area.points.length * cfg.imageWidth));
      label.setAttribute('y', String(center.y / area.points.length * cfg.imageHeight));
      label.setAttribute('class', 'map-area-label');
      label.textContent = areaName;
      areaLabels.push(label);
    }
  }

  if (mapAreaDrawing?.points.length) {
    const points = [...mapAreaDrawing.points];
    if (mapAreaDrawing.preview) points.push(mapAreaDrawing.preview);
    const line = document.createElementNS(MAP_AREA_SVG_NS, 'path');
    line.setAttribute('d', _mapAreaSvgPath(points, mapAreaDrawing.points.length >= 3 && !mapAreaDrawing.preview));
    line.setAttribute('class', 'map-area-draft');
    svg.appendChild(line);
    mapAreaDrawing.points.forEach(point => {
      const dot = document.createElementNS(MAP_AREA_SVG_NS, 'circle');
      const cfg = _getCurrentMapConfig();
      dot.setAttribute('cx', String(Number(point[0]) * cfg.imageWidth));
      dot.setAttribute('cy', String(Number(point[1]) * cfg.imageHeight));
      dot.setAttribute('r', '5');
      dot.setAttribute('class', 'map-area-draft-point');
      svg.appendChild(dot);
    });
  } else if (mapAreaDraftPoints && _validMapAreaPoints(mapAreaDraftPoints)) {
    const path = document.createElementNS(MAP_AREA_SVG_NS, 'path');
    path.setAttribute('d', _mapAreaSvgPath(mapAreaDraftPoints));
    path.setAttribute('class', 'map-area-pending');
    if (mapAreaModalCtx?.mode === 'add') {
      path.setAttribute('fill', _mapAreaColor(mapAreaModalColors.fill, '#4c8bf5'));
      path.setAttribute('fill-opacity', String(_mapAreaOpacity(Number(document.getElementById('map-area-opacity')?.value) / 100)));
      _setMapAreaStroke(path, _mapAreaColor(mapAreaModalColors.stroke, '#cfe2ff'),
        document.getElementById('map-area-stroke-style')?.value);
    } else {
      path.setAttribute('fill', '#4c8bf5');
      path.setAttribute('fill-opacity', '0.2');
      path.setAttribute('stroke', '#8db9ff');
    }
    svg.appendChild(path);
  }

  // Les libellés sont ajoutés après toutes les formes pour qu'une aire
  // dessinée plus tard ne puisse pas recouvrir le nom d'une aire précédente.
  areaLabels.forEach(label => svg.appendChild(label));
}

function _clampMapAreaPoint(pos) {
  return {
    x: Math.max(0, Math.min(1, Number(pos.x) || 0)),
    y: Math.max(0, Math.min(1, Number(pos.y) || 0)),
  };
}

function _addMapAreaPoint(clientX, clientY) {
  if (!mapAreaDrawing || !_canAccessMap()) return;
  if (mapAreaDrawing.points.length >= 300) { showToast(t('map_area_max_points_reached')); return; }
  const pos = _v2m(clientX, clientY);
  if (pos.x < 0 || pos.x > 1 || pos.y < 0 || pos.y > 1) return;
  mapAreaDrawing.points.push([Number(pos.x.toFixed(6)), Number(pos.y.toFixed(6))]);
  mapAreaDrawing.preview = null;
  _renderMapAreas();
}

function startMapAreaDrawing() {
  if (!_canAccessMap() || !currentUser) return;
  const layer = _ownLayer();
  if (!layer) { showToast(t('map_layer_select_for_items')); return; }
  if (mapAreaDrawing) cancelMapAreaDrawing();
  if (mapMoveMode) cancelMapMarkerPlacement();
  closeMapAreaModal();
  mapAreaDraftPoints = null;
  mapAreaDraftLayerId = layer.id;
  mapAreaDrawing = { layerId: layer.id, points: [], preview: null };
  _closePopup();
  _mapViewport?.classList.add('map-area-drawing');
  const drawButton = document.getElementById('map-area-draw-btn');
  drawButton?.classList.add('active');
  drawButton?.setAttribute('aria-pressed', 'true');
  const hint = document.createElement('div');
  hint.id = 'map-area-draw-hint';
  hint.innerHTML = `<span>${t('map_area_draw_instruction')}</span>
    <button type="button" onclick="undoMapAreaPoint()">${t('map_area_draw_undo')}</button>
    <button type="button" class="primary" onclick="finishMapAreaDrawing()">${t('map_area_draw_finish')}</button>
    <button type="button" onclick="cancelMapAreaDrawing()">${t('map_area_draw_cancel')}</button>`;
  _mapViewport?.appendChild(hint);
  _renderMapAreas();
}

function undoMapAreaPoint() {
  if (!mapAreaDrawing?.points.length) return;
  mapAreaDrawing.points.pop();
  _renderMapAreas();
}

function cancelMapAreaDrawing() {
  if (!mapAreaDrawing && !mapAreaDraftPoints) return;
  mapAreaDrawing = null;
  mapAreaDraftPoints = null;
  mapAreaDraftLayerId = null;
  _mapViewport?.classList.remove('map-area-drawing');
  const drawButton = document.getElementById('map-area-draw-btn');
  drawButton?.classList.remove('active');
  drawButton?.setAttribute('aria-pressed', 'false');
  document.getElementById('map-area-draw-hint')?.remove();
  _renderMapAreas();
}

function finishMapAreaDrawing() {
  if (!mapAreaDrawing) return;
  if (!_validMapAreaPoints(mapAreaDrawing.points)) {
    showToast(t('map_area_need_three_points'));
    return;
  }
  mapAreaDraftPoints = mapAreaDrawing.points.map(point => [...point]);
  mapAreaDraftLayerId = mapAreaDrawing.layerId;
  mapAreaDrawing = null;
  _mapViewport?.classList.remove('map-area-drawing');
  const drawButton = document.getElementById('map-area-draw-btn');
  drawButton?.classList.remove('active');
  drawButton?.setAttribute('aria-pressed', 'false');
  document.getElementById('map-area-draw-hint')?.remove();
  openMapAreaModal('add');
  _renderMapAreas();
}

function openMapAreaModal(mode, areaId = null) {
  if (mode === 'edit' && (!areaId || !_canEditMapArea(areaId))) return;
  if (mode === 'add' && !_validMapAreaPoints(mapAreaDraftPoints)) return;
  mapAreaModalCtx = { mode, id: areaId };
  const area = mode === 'edit' ? _findMapAreaContext(areaId)?.area : null;
  const areaColors = _getMapAreaColors();
  const fillDefault = area?.fill_color || areaColors[0] || null;
  const strokeDefault = area?.stroke_color || areaColors[1] || areaColors[0] || null;
  mapAreaModalColors = { fill: fillDefault, stroke: strokeDefault };
  document.getElementById('map-area-modal-title').textContent = t(mode === 'add' ? 'map_area_modal_new' : 'map_area_modal_edit');
  document.getElementById('map-area-name').value = area?.name || '';
  document.getElementById('map-area-description').value = area?.description || '';
  document.getElementById('map-area-stroke-style').value = _normalizeMapAreaStrokeStyle(area?.stroke_style);
  _renderMapAreaColorSwatches('fill', fillDefault);
  _renderMapAreaColorSwatches('stroke', strokeDefault);
  document.getElementById('map-area-opacity').value = String(Math.round(_mapAreaOpacity(area?.fill_opacity) * 100));
  document.getElementById('map-area-opacity-value').textContent = `${document.getElementById('map-area-opacity').value}%`;
  document.getElementById('map-area-delete-btn').hidden = mode !== 'edit';
  const linkType = document.getElementById('map-area-link-type');
  if (linkType) {
    linkType.value = area?.linked_type || '';
    _refreshMapAreaLinkOptions(area?.linked_id);
  }
  const saveButton = document.querySelector('#map-area-modal .map-modal-save-btn');
  if (saveButton) saveButton.disabled = !mapAreaModalColors.fill || !mapAreaModalColors.stroke;
  document.getElementById('map-area-modal').classList.add('open');
  document.getElementById('map-area-name').focus();
  _closePopup();
  _renderMapAreas();
}

function _renderMapAreaColorSwatches(kind, currentColor) {
  const container = document.getElementById(`map-area-${kind}-swatches`);
  if (!container) return;
  const labels = _getCurrentColorLabels();
  const areaColors = _getMapAreaColors();
  const colors = [...areaColors];
  if (_mapAreaColor(currentColor, '') && !colors.includes(currentColor)) colors.push(currentColor);
  const selectedColor = colors.includes(currentColor) ? currentColor : (areaColors[0] || null);
  mapAreaModalColors[kind] = selectedColor;
  if (!colors.length) {
    container.innerHTML = `<div class="map-modal-no-colors">${t('map_modal_no_colors')}</div>`;
    return;
  }
  container.innerHTML = colors.map(color => {
    const isExistingCustom = !areaColors.includes(color);
    const extraColorLabel = color.toLowerCase() === '#000000' ? t('map_area_color_black')
      : color.toLowerCase() === '#ffffff' ? t('map_area_color_white') : '';
    const label = labels[color] || extraColorLabel || (isExistingCustom ? t('map_area_existing_color') : color);
    const lightClass = color.toLowerCase() === '#ffffff' ? ' light' : '';
    return `<button type="button" class="map-color-swatch map-area-color-swatch${lightClass}${color === selectedColor ? ' selected' : ''}"
      style="background:${_mapAreaColor(color, '#777')}" title="${esc(label)}"
      aria-label="${esc(label)}" aria-pressed="${color === selectedColor}"
      onclick="selectMapAreaColor('${kind}','${color}',this)"></button>`;
  }).join('');
}

function selectMapAreaColor(kind, color, button) {
  if (!['fill', 'stroke'].includes(kind) || !_mapAreaColor(color, '')) return;
  mapAreaModalColors[kind] = color;
  const container = document.getElementById(`map-area-${kind}-swatches`);
  container?.querySelectorAll('.map-area-color-swatch').forEach(el => {
    const selected = el === button;
    el.classList.toggle('selected', selected);
    el.setAttribute('aria-pressed', String(selected));
  });
  const saveButton = document.querySelector('#map-area-modal .map-modal-save-btn');
  if (saveButton) saveButton.disabled = !mapAreaModalColors.fill || !mapAreaModalColors.stroke;
  _renderMapAreas();
}

function closeMapAreaModal(force = false) {
  if (mapAreaSaving && !force) return;
  document.getElementById('map-area-modal')?.classList.remove('open');
  const wasAdd = mapAreaModalCtx?.mode === 'add';
  mapAreaModalCtx = null;
  if (wasAdd) {
    mapAreaDraftPoints = null;
    mapAreaDraftLayerId = null;
  }
  mapAreaModalColors = { fill: null, stroke: null };
  _renderMapAreas();
}

function updateMapAreaOpacityLabel() {
  const input = document.getElementById('map-area-opacity');
  const label = document.getElementById('map-area-opacity-value');
  if (input && label) label.textContent = `${input.value}%`;
  _renderMapAreas();
}

async function submitMapAreaModal() {
  if (!mapAreaModalCtx || mapAreaSaving) return;
  const name = document.getElementById('map-area-name').value.trim();
  const description = document.getElementById('map-area-description').value.trim();
  if (!name) { document.getElementById('map-area-name').focus(); return; }
  if (name.length > 80 || description.length > 1000) return;
  if (!mapAreaModalColors.fill || !mapAreaModalColors.stroke) {
    showToast(t('map_area_select_colors'));
    return;
  }
  const points = mapAreaModalCtx.mode === 'add'
    ? mapAreaDraftPoints
    : _findMapAreaContext(mapAreaModalCtx.id)?.area?.points;
  if (!_validMapAreaPoints(points)) { showToast(t('map_area_need_three_points')); return; }
  const payload = {
    name,
    description,
    fill_color: _mapAreaColor(mapAreaModalColors.fill, '#4c8bf5'),
    stroke_color: _mapAreaColor(mapAreaModalColors.stroke, '#cfe2ff'),
    stroke_style: _normalizeMapAreaStrokeStyle(document.getElementById('map-area-stroke-style').value),
    fill_opacity: _mapAreaOpacity(Number(document.getElementById('map-area-opacity').value) / 100),
    linked_type: document.getElementById('map-area-link-type').value || null,
    linked_id: document.getElementById('map-area-link-id').value || null,
  };
  mapAreaSaving = true;
  const modalButtons = document.querySelectorAll('#map-area-modal button');
  modalButtons.forEach(button => { button.disabled = true; });
  try {
    if (await _saveMapAreaToDB(payload)) closeMapAreaModal(true);
  } finally {
    mapAreaSaving = false;
    modalButtons.forEach(button => { button.disabled = false; });
  }
}

function _renderMarker(m, owned) {
  if (!_mapViewport || !_isMarkerOnCurrentMap(m)) return;
  if (!_isLayerVisible(m.map_layer_id)) return;
  if (!_isColorVisible(m.color)) return;
  const size = MAP_CONFIG.markerSize;

  const shape = _getMarkerShapeForColor(m.color);
  const el = document.createElement('div');
  el.className = 'map-marker'
    + (getMarkerShapeDef(shape).anchor === 'center' ? ' map-marker--anchor-center' : '');
  el.id        = 'marker-' + m.id;
  el.dataset.layerId = m.map_layer_id || '';
  el.dataset.rx = String(m.x);
  el.dataset.ry = String(m.y);
  _positionMarkerElement(el, m.x, m.y);

  el.innerHTML = markerShapeSVG(shape, m.color, size,
      { className: 'map-marker-pin', opacity: 0.92, icon: _getMarkerIconForColor(m.color) })
    + `<div class="map-marker-label">${esc(m.name)}</div>`;

  el.addEventListener('click', e => {
    e.stopPropagation();
    if (mapMoveMode) {
      _placeMapMarkerAt(mapMoveMode.markerId, e.clientX, e.clientY);
      return;
    }
    if (mapDrag.moved) return;
    _openPopup(m.id, owned);
  });

  _mapViewport.appendChild(el);
}

function _refreshMarkerDOM(m) {
  const el = document.getElementById('marker-' + m.id);
  if (!_isLayerVisible(m.map_layer_id)) { el?.remove(); return; }
  if (!el) { _renderMarker(m, true); return; }
  // La couleur peut avoir changé, et avec elle la forme associée :
  // on régénère le SVG plutôt que de retoucher le fill.
  const shape = _getMarkerShapeForColor(m.color);
  el.classList.toggle('map-marker--anchor-center', getMarkerShapeDef(shape).anchor === 'center');
  const svg = el.querySelector('svg.map-marker-pin');
  if (svg) svg.outerHTML = markerShapeSVG(shape, m.color, MAP_CONFIG.markerSize,
    { className: 'map-marker-pin', opacity: 0.92, icon: _getMarkerIconForColor(m.color) });
  const label = el.querySelector('.map-marker-label');
  if (label) label.textContent = m.name;
  el.dataset.rx = String(m.x);
  el.dataset.ry = String(m.y);
  _positionMarkerElement(el, m.x, m.y);
}

function _positionMarkerElement(el, rx, ry) {
  const cfg = _getCurrentMapConfig();
  if (!cfg) return;
  const vx = rx * cfg.imageWidth * mapTransform.scale + mapTransform.x;
  const vy = ry * cfg.imageHeight * mapTransform.scale + mapTransform.y;
  el.style.left = vx + 'px';
  el.style.top  = vy + 'px';
}

function _clampMapMarkerPosition(pos) {
  return {
    x: Math.max(0, Math.min(1, Number(pos.x) || 0)),
    y: Math.max(0, Math.min(1, Number(pos.y) || 0)),
  };
}

function _canEditMapMarker(markerId, renderedPermission) {
  if (!renderedPermission || !_canAccessMap()) return false;
  const context = _findMarkerContext(markerId);
  return !!context && (context.own || isUniverseGM());
}

function startMapMarkerPlacement(markerId, renderedPermission) {
  if (!_canEditMapMarker(markerId, renderedPermission) || mapMarkerMoveSaving.has(markerId)) return;
  const context = _findMarkerContext(markerId);
  if (!context || !_mapViewport) return;

  cancelMapMarkerPlacement();
  mapMoveMode = { markerId, canEdit: renderedPermission };
  _closePopup();
  _mapViewport.classList.add('map-marker-placement-mode');
  document.getElementById('marker-' + markerId)?.classList.add('map-marker--move-source');

  const hint = document.createElement('div');
  hint.id = 'map-move-hint';
  hint.setAttribute('role', 'status');
  hint.setAttribute('aria-live', 'polite');
  const instruction = document.createElement('span');
  instruction.textContent = t('map_move_instruction');
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = t('map_move_cancel');
  cancel.addEventListener('click', e => {
    e.stopPropagation();
    cancelMapMarkerPlacement();
  });
  hint.append(instruction, cancel);
  hint.addEventListener('mousedown', e => e.stopPropagation());
  _mapViewport.appendChild(hint);
}

function cancelMapMarkerPlacement() {
  const markerId = mapMoveMode?.markerId;
  mapMoveMode = null;
  _mapViewport?.classList.remove('map-marker-placement-mode');
  document.getElementById('map-move-hint')?.remove();
  if (markerId) document.getElementById('marker-' + markerId)?.classList.remove('map-marker--move-source');
}

async function _placeMapMarkerAt(markerId, clientX, clientY) {
  const move = mapMoveMode;
  if (!move || move.markerId !== markerId) return;
  const pos = _clampMapMarkerPosition(_v2m(clientX, clientY));
  cancelMapMarkerPlacement();
  const context = _findMarkerContext(markerId);
  if (!context || !_canEditMapMarker(markerId, move.canEdit)) return;
  const previous = { x: Number(context.marker.x), y: Number(context.marker.y) };
  if (Math.abs(previous.x - pos.x) < 0.000001 && Math.abs(previous.y - pos.y) < 0.000001) return;
  await _persistMapMarkerPosition(markerId, pos, previous, move.canEdit);
}

async function _persistMapMarkerPosition(markerId, position, previous, renderedPermission, options = {}) {
  if (mapMarkerMoveSaving.has(markerId) || !_canEditMapMarker(markerId, renderedPermission)) return false;
  const context = _findMarkerContext(markerId);
  if (!context) return false;
  const next = _clampMapMarkerPosition(position);
  const from = { x: Number(previous.x), y: Number(previous.y) };
  mapMarkerMoveSaving.add(markerId);
  const el = document.getElementById('marker-' + markerId);
  if (el) {
    el.dataset.rx = String(next.x);
    el.dataset.ry = String(next.y);
    _positionMarkerElement(el, next.x, next.y);
    _renderPermanentLabels();
  }
  try {
    const saved = await _saveMarkerToDB({ x: next.x, y: next.y }, {
      mode: 'edit',
      id: markerId,
      restoreMarkerOnError: true,
      successMessage: options.successMessage || t('map_toast_marker_moved'),
    });
    if (saved && options.allowUndo !== false) _showMapMarkerMoveUndo(markerId, from, next, renderedPermission);
    return saved;
  } finally {
    mapMarkerMoveSaving.delete(markerId);
  }
}

function _showMapMarkerMoveUndo(markerId, previous, current, renderedPermission) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'map-move-undo-btn';
  undo.textContent = t('map_move_undo');
  undo.addEventListener('click', async e => {
    e.stopPropagation();
    undo.disabled = true;
    const undone = await _persistMapMarkerPosition(markerId, previous, current, renderedPermission, {
      allowUndo: false,
      successMessage: t('map_toast_marker_move_undone'),
    });
    if (!undone) undo.disabled = false;
  });
  toast.append(' ', undo);
  setTimeout(() => undo.remove(), 2800);
}

function _repositionRenderedMarkers() {
  if (!_mapViewport) return;
  _mapViewport.querySelectorAll('.map-marker').forEach(el => {
    const rx = parseFloat(el.dataset.rx);
    const ry = parseFloat(el.dataset.ry);
    if (Number.isFinite(rx) && Number.isFinite(ry)) _positionMarkerElement(el, rx, ry);
  });
  _renderPermanentLabels();
}

function _updateMarkerCount() {
  const el = document.getElementById('map-marker-count');
  if (!el) return;
  const own      = Object.values(mapMarkers)
    .filter(m => _isMarkerOnCurrentMap(m) && _isLayerVisible(m.map_layer_id) && _isColorVisible(m.color)).length;
  const followed = Object.values(mapFollowedLayers)
    .filter(({ layer }) => _normalizeMapKey(layer.map_key) === currentMapKey && _isLayerVisible(layer.id))
    .reduce((acc, { markers }) =>
      acc + Object.values(markers)
        .filter(m => _isMarkerOnCurrentMap(m) && _isColorVisible(m.color)).length, 0);
  const total = own + followed;
  el.innerHTML = ti(total === 1 ? 'map_marker_count_one' : 'map_marker_count_many', { n: total });
}

// ══════════════════════════════════════════════════════════════
// POPUP D'INFO
// ══════════════════════════════════════════════════════════════

/** Nom affichable de l'objet lié à un marqueur, si connu localement. */
function _linkedObjectName(type, id) {
  if (type === 'char') return chars[id]?.name || followedChars[id]?.name || null;
  if (type === 'doc')  return documents[id]?.title || followedDocuments[id]?.title || null;
  if (type === 'map')  return (mapsConfig || []).find(m => m.id === id)?.name || null;
  return null;
}

/** Icône affichée devant le lien d'un marqueur, selon le type d'objet lié. */
function _linkedTypeIcon(type) {
  if (type === 'char') return '👤';
  if (type === 'doc')  return '📄';
  if (type === 'map')  return '🗺️';
  return '🔗';
}

/** Ouvre la fiche de l'objet lié à un marqueur et ferme la popup. */
function _openMarkerLinkedObject(type, id) {
  _closePopup();
  if (type === 'char') navigateToChar(id);
  else if (type === 'doc') navigateToDoc(id);
  else if (type === 'map') navigateToMap(id);
}

function _openPopup(markerId, owned) {
  let m = mapMarkers[markerId];
  let ownerName = null;
  let layerName = m ? _layerDisplayName(mapOwnLayers[m.map_layer_id]) : null;
  if (!m) {
    for (const { layer, markers } of Object.values(mapFollowedLayers)) {
      if (markers[markerId]) {
        m = markers[markerId];
        ownerName = layer._owner_name;
        layerName = _layerDisplayName(layer);
        break;
      }
    }
  }
  if (!m) return;
  mapOpenPopup = { type: 'marker', id: markerId, owned };

  document.getElementById('map-popup')?.remove();

  const popup = document.createElement('div');
  popup.className = 'map-popup'; popup.id = 'map-popup';

  popup.innerHTML = `
    <div class="map-popup-header">
      <div class="map-popup-color-dot" style="background:${m.color}"></div>
      <div class="map-popup-name">${esc(m.name)}</div>
      <button class="map-popup-close" onclick="_closePopup()">✕</button>
    </div>
    ${m.description ? `<div class="map-popup-desc">${esc(m.description)}</div>` : ''}
    ${m.linked_type && m.linked_id ? `
    <div class="map-popup-link">
      <a href="#" onclick="event.preventDefault(); _openMarkerLinkedObject('${m.linked_type}','${m.linked_id}')">
        ${_linkedTypeIcon(m.linked_type)} ${esc(_linkedObjectName(m.linked_type, m.linked_id) || t('map_popup_link_' + m.linked_type))}
      </a>
    </div>` : ''}
    ${layerName ? `<div class="map-popup-owner">${ownerName ? `${t('followed_owner_prefix')}${esc(ownerName)} · ` : ''}${esc(layerName)}</div>` : ''}
    ${owned ? `
    <div class="map-popup-actions">
      <button class="map-popup-move-btn"
        onclick="event.stopPropagation(); startMapMarkerPlacement('${markerId}',true)">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
          width="11" height="11"><path d="M8 1v14M1 8h14M5 4 8 1l3 3M5 12l3 3 3-3M4 5 1 8l3 3M12 5l3 3-3 3"/></svg>
        ${t('map_move_action')}
      </button>
      <button class="map-popup-edit-btn"
        onclick="openMapMarkerModal('edit',null,null,'${markerId}')">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
          width="11" height="11"><path d="M11 2l3 3-9 9H2v-3z"/></svg>
        ${t('btn_edit')}
      </button>
      <button class="map-popup-delete-btn" onclick="deleteMapMarker('${markerId}')">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
          width="11" height="11">
          <polyline points="3,4 13,4"/>
          <path d="M5 4V2h6v2M6 7v5M10 7v5"/>
          <path d="M4 4l1 10h6l1-10"/>
        </svg>
        ${t('btn_delete')}
      </button>
    </div>` : ''}`;

  _mapViewport.appendChild(popup);
  _repositionPopupOn(markerId, popup);
}

function _openMapAreaPopup(areaId) {
  const context = _findMapAreaContext(areaId);
  if (!context) return;
  const area = context.area;
  const layer = context.own ? context.layer : context.followedEntry?.layer;
  const ownerName = context.own ? null : layer?._owner_name;
  const layerName = layer ? _layerDisplayName(layer) : null;
  const canEdit = _canEditMapArea(areaId);
  mapOpenPopup = { type: 'area', id: areaId };
  document.getElementById('map-popup')?.remove();

  const popup = document.createElement('div');
  popup.className = 'map-popup';
  popup.id = 'map-popup';
  popup.innerHTML = `
    <div class="map-popup-header">
      <div class="map-popup-color-dot" style="background:${_mapAreaColor(area.fill_color, '#4c8bf5')}"></div>
      <div class="map-popup-name">${esc(area.name || t('map_area_unnamed'))}</div>
      <button class="map-popup-close" onclick="_closePopup()">✕</button>
    </div>
    ${area.description ? `<div class="map-popup-desc">${esc(area.description)}</div>` : ''}
    ${area.linked_type && area.linked_id ? `
    <div class="map-popup-link">
      <a href="#" onclick="event.preventDefault(); _openMarkerLinkedObject('${area.linked_type}','${area.linked_id}')">
        ${_linkedTypeIcon(area.linked_type)} ${esc(_linkedObjectName(area.linked_type, area.linked_id) || t('map_popup_link_' + area.linked_type))}
      </a>
    </div>` : ''}
    ${layerName ? `<div class="map-popup-owner">${ownerName ? `${t('followed_owner_prefix')}${esc(ownerName)} · ` : ''}${esc(layerName)}</div>` : ''}
    ${canEdit ? `
    <div class="map-popup-actions">
      <button class="map-popup-edit-btn" onclick="openMapAreaModal('edit','${areaId}')">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
          width="11" height="11"><path d="M11 2l3 3-9 9H2v-3z"/></svg>
        ${t('btn_edit')}
      </button>
      <button class="map-popup-delete-btn" onclick="deleteMapArea('${areaId}')">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5"
          width="11" height="11"><polyline points="3,4 13,4"/><path d="M5 4V2h6v2M6 7v5M10 7v5"/><path d="M4 4l1 10h6l1-10"/></svg>
        ${t('btn_delete')}
      </button>
    </div>` : ''}`;

  _mapViewport.appendChild(popup);
  _repositionAreaPopup(areaId, popup);
}

function _repositionPopup() {
  if (!mapOpenPopup) return;
  const popup = document.getElementById('map-popup');
  if (!popup) return;
  if (mapOpenPopup.type === 'area') _repositionAreaPopup(mapOpenPopup.id, popup);
  else _repositionPopupOn(mapOpenPopup.id, popup);
}

function _repositionAreaPopup(areaId, popup) {
  if (window.matchMedia('(max-width: 768px)').matches) return;
  const area = _findMapAreaContext(areaId)?.area;
  if (!area || !_validMapAreaPoints(area.points)) return;
  const center = area.points.reduce((acc, point) => ({ x: acc.x + Number(point[0]), y: acc.y + Number(point[1]) }), { x: 0, y: 0 });
  const { x: cx, y: cy } = _m2c(center.x / area.points.length, center.y / area.points.length);
  const vx = cx * mapTransform.scale + mapTransform.x;
  const vy = cy * mapTransform.scale + mapTransform.y;
  const pw = popup.offsetWidth || 240, ph = popup.offsetHeight || 120;
  const vw = _mapViewport.clientWidth, vh = _mapViewport.clientHeight;
  let left = vx - pw / 2;
  let top = vy - ph - 12;
  if (left < 8) left = 8;
  if (left + pw > vw) left = vw - pw - 8;
  if (top < 8) top = vy + 12;
  popup.style.left = left + 'px';
  popup.style.top = top + 'px';
}

function _repositionPopupOn(markerId, popup) {
  if (window.matchMedia('(max-width: 768px)').matches) return; // pleine écran, fixée par CSS
  let m = mapMarkers[markerId];
  if (!m) {
    for (const { markers } of Object.values(mapFollowedLayers)) {
      if (markers[markerId]) { m = markers[markerId]; break; }
    }
  }
  if (!m) return;
  const { x: cx, y: cy } = _m2c(m.x, m.y);
  const vx = cx * mapTransform.scale + mapTransform.x;
  const vy = cy * mapTransform.scale + mapTransform.y;
  const pw = popup.offsetWidth || 240, ph = popup.offsetHeight || 120;
  const vw = _mapViewport.clientWidth, vh = _mapViewport.clientHeight;
  let left = vx - pw / 2;
  let top  = vy - MAP_CONFIG.markerSize * 1.4 - ph - 8;
  if (left < 8)       left = 8;
  if (left + pw > vw) left = vw - pw - 8;
  if (top  < 8)       top  = vy + MAP_CONFIG.markerSize + 8;
  popup.style.left = left + 'px';
  popup.style.top  = top  + 'px';
}

function _closePopup() {
  document.getElementById('map-popup')?.remove();
  mapOpenPopup = null;
}

// ══════════════════════════════════════════════════════════════
// MODALE MARQUEUR
// ══════════════════════════════════════════════════════════════

function openMapMarkerModal(mode, rx, ry, markerId) {
  mapModalCtx = { mode, x: rx, y: ry, id: markerId };
  const m = (mode === 'edit' && markerId) ? _findMarkerContext(markerId)?.marker : null;

  // Seules les couleurs libellées par le propriétaire de l'univers (visibles
  // dans la légende) sont proposées à la création/édition d'un marqueur.
  const labels        = _getCurrentColorLabels();
  const allowedColors = _getLegendColors();
  mapModalColor = (m?.color && allowedColors.includes(m.color)) ? m.color : (allowedColors[0] || null);

  document.getElementById('map-modal-title-text').textContent =
    mode === 'add' ? t('map_modal_new_marker') : t('map_modal_edit_marker');
  document.getElementById('map-modal-name').value = m?.name        || '';
  document.getElementById('map-modal-desc').value = m?.description || '';

  const swatchesEl = document.getElementById('map-modal-swatches');
  const saveBtn    = document.getElementById('map-modal-save-btn');
  if (!allowedColors.length) {
    swatchesEl.innerHTML = `<div class="map-modal-no-colors">${t('map_modal_no_colors')}</div>`;
    if (saveBtn) saveBtn.disabled = true;
  } else {
    const shapes = _getCurrentColorShapes();
    const icons  = _getCurrentColorIcons();
    swatchesEl.innerHTML = allowedColors.map(c => `
      <div class="map-color-swatch ${c === mapModalColor ? 'selected' : ''}"
        title="${esc(labels[c])}" onclick="selectMapModalColor('${c}',this)">${markerShapeSVG(shapes[c], c, 16, { icon: icons[c] })}</div>`
    ).join('');
    if (saveBtn) saveBtn.disabled = false;
  }

  document.getElementById('map-modal-link-type').value = m?.linked_type || '';
  _refreshMapModalLinkOptions(m?.linked_id);

  document.getElementById('map-marker-modal').classList.add('open');
  requestAnimationFrame(() => document.getElementById('map-modal-name').focus());
  _closePopup();
}

/**
 * Personnages/documents que l'utilisateur peut lier à un marqueur : les
 * siens plus tout ce qui lui est visible dans l'univers (RLS), càd les
 * stores `followedChars`/`followedDocuments` déjà filtrés côté serveur
 * selon le partage de campagne et le statut public des objets.
 */
function _universeItemsOfType(type) {
  if (type === 'char') return [
    ...Object.values(chars).map(c => ({ id: c._db_id, name: c.name || '—' })),
    ...Object.values(followedChars).map(c => ({ id: c._db_id, name: `${c.name || '—'} (${c._owner_name})` })),
  ];
  if (type === 'doc') return [
    ...Object.values(documents).map(d => ({ id: d.id, name: d.title || '—' })),
    ...Object.values(followedDocuments).map(d => ({ id: d.id, name: `${d.title || '—'} (${d._owner_name})` })),
  ];
  if (type === 'map') return (mapsConfig || [])
    .filter(m => m.key !== currentMapKey)
    .map(m => ({ id: m.id, name: m.name || '—' }));
  return [];
}

/** Peuple le select d'objets liés selon le type choisi (personnage/document). */
function _refreshLinkedObjectOptions(typeSelectId, idSelectId, selectedId) {
  const type = document.getElementById(typeSelectId)?.value || '';
  const select = document.getElementById(idSelectId);
  if (!select) return;
  if (!type) { select.innerHTML = ''; select.disabled = true; return; }
  const items = _universeItemsOfType(type);
  select.disabled = false;
  select.innerHTML = `<option value="">${t('map_modal_link_select_ph')}</option>` +
    items.map(it => `<option value="${it.id}" ${it.id === selectedId ? 'selected' : ''}>${esc(it.name)}</option>`).join('');
}

function _refreshMapModalLinkOptions(selectedId) {
  _refreshLinkedObjectOptions('map-modal-link-type', 'map-modal-link-id', selectedId);
}

function _refreshMapAreaLinkOptions(selectedId) {
  _refreshLinkedObjectOptions('map-area-link-type', 'map-area-link-id', selectedId);
}

function selectMapModalColor(color, el) {
  mapModalColor = color;
  document.querySelectorAll('.map-color-swatch').forEach(s => s.classList.remove('selected'));
  el.classList.add('selected');
}

function closeMapMarkerModal() {
  document.getElementById('map-marker-modal').classList.remove('open');
  mapModalCtx = null;
}

async function submitMapMarkerModal() {
  if (!mapModalColor) return; // aucune couleur libellée disponible pour cette carte
  const name = document.getElementById('map-modal-name').value.trim();
  const desc = document.getElementById('map-modal-desc').value.trim();
  if (!name) { document.getElementById('map-modal-name').focus(); return; }
  const linkType = document.getElementById('map-modal-link-type').value;
  const linkId   = document.getElementById('map-modal-link-id').value;
  const ctx = { ...mapModalCtx };
  const payload = {
    name, description: desc, color: mapModalColor,
    linked_type: linkType && linkId ? linkType : null,
    linked_id:   linkType && linkId ? linkId   : null,
    ...(ctx.mode === 'add' && {
      x: Math.max(0, Math.min(1, ctx.x)),
      y: Math.max(0, Math.min(1, ctx.y)),
    }),
  };
  closeMapMarkerModal();
  await _saveMarkerToDB(payload, ctx);
}

document.addEventListener('keydown', e => {
  const modal = document.getElementById('map-marker-modal');
  if (modal?.classList.contains('open')) {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault(); submitMapMarkerModal();
    }
    if (e.key === 'Escape') closeMapMarkerModal();
  }
  const areaModal = document.getElementById('map-area-modal');
  if (areaModal?.classList.contains('open')) {
    if (e.key === 'Enter' && !e.shiftKey && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault(); submitMapAreaModal();
    }
    if (e.key === 'Escape') closeMapAreaModal();
  }
});

// ══════════════════════════════════════════════════════════════
// SWITCH PUBLIC/PRIVÉ DE LA COUCHE DE MARQUEURS
// ══════════════════════════════════════════════════════════════

function _renderVisibilityToggle() {
  const btn = document.getElementById('map-visibility-btn');
  if (!btn) return;
  const layer = _ownLayer();
  const isPublic = !!layer?.is_public;
  btn.disabled = !layer;
  btn.classList.toggle('public', isPublic);
  btn.querySelector('.pub-toggle-track')?.classList.toggle('on', isPublic);
  btn.title = !layer
    ? t('map_layer_select_for_markers')
    : `${isPublic ? t('map_visibility_title_public') : t('map_visibility_title_private')} ${_layerDisplayName(layer)}`;
  const label = document.getElementById('map-visibility-label');
  if (label) label.textContent = isPublic ? t('map_public_active') : t('map_public_private');
}

const MAP_LEGEND_I18N = {
  fr: {
    map_legend_btn:   'Légende',
    map_legend_title: 'Filtres d’affichage',
    map_legend_reset: 'Tout afficher',
    map_legend_areas: 'Aires',
    map_labels_btn:   'Libellés',
  },
  en: {
    map_legend_btn:   'Legend',
    map_legend_title: 'Display filters',
    map_legend_reset: 'Show all',
    map_legend_areas: 'Areas',
    map_labels_btn:   'Labels',
  },
};
Object.keys(MAP_LEGEND_I18N).forEach(lang => {
  if (TRANSLATIONS[lang]) Object.assign(TRANSLATIONS[lang], MAP_LEGEND_I18N[lang]);
});
