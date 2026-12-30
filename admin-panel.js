// ══════════════════════════════════════════════════════════════
// Camply — Panneau d'administration
//
// Statistiques globales (objets, univers, stockage, base de données,
// images orphelines) et purge des fichiers orphelins. Réservé aux
// comptes listés dans public.admin_users (cf. sql/30_admin_panel.sql) :
// l'entrée de menu (.admin-menu-item) reste masquée pour tout le monde
// d'autre, et chaque RPC admin_* revérifie is_admin() côté serveur.
//
// Chargé après i18n.js et supabase-client.js, avant scripts.js qui
// appelle adminPanel.checkAndShowMenu() depuis onSignedIn().
// ══════════════════════════════════════════════════════════════

Object.assign(TRANSLATIONS.fr, {
  user_admin_panel:     'Panneau d\'administration',
  admin_back_btn:       '← Retour',
  admin_title:          'Panneau d\'administration',
  admin_refresh_btn:    'Actualiser',
  admin_card_objects:   'Objets des utilisateurs',
  admin_card_universes: 'Univers',
  admin_card_storage:   'Stockage (fichiers)',
  admin_card_database:  'Base de données',
  admin_card_orphans:   'Images orphelines',
  admin_card_users:          'Utilisateurs',
  admin_card_universes_list: 'Univers',
  admin_card_users_total:    'Utilisateurs (total)',
  admin_card_users_active:   'Utilisateurs actifs (30 jours)',
  admin_users_active_pct:    '${active} actifs sur 30 jours · ${pct}% des comptes',
  admin_purge_btn:      'Purger les fichiers orphelins',
  admin_universes_active_paused: '${active} actifs · ${paused} en pause',
  admin_orphans_count:  '${count} fichier(s) · ${size}',
  admin_purge_none:     'Aucun fichier orphelin.',
  admin_purge_done:     '${count} fichier(s) supprimé(s) (${size}).',
  admin_load_error:     'Erreur lors du chargement des statistiques.',
  toast_admin_purge_done: 'Fichiers orphelins purgés !',
  admin_search_users_ph:      'Rechercher par nom ou email…',
  admin_search_universes_ph:  'Rechercher par nom ou propriétaire…',
  admin_no_results:           'Aucun résultat.',
  admin_pagination_info:      'Page ${page}/${pages} · ${count} résultat(s)',
  admin_th_user:             'Utilisateur',
  admin_th_user_status:      'Statut (30 j)',
  admin_th_last_seen:        'Dernière visite',
  admin_th_universes_owned:  'Univers possédés',
  admin_th_objects:          'Objets',
  admin_th_universe_limit:   'Limite d\'univers',
  admin_th_name:             'Nom',
  admin_th_owner:            'Propriétaire',
  admin_th_members:          'Membres',
  admin_th_status:           'Statut',
  admin_save_btn:            'Enregistrer',
  admin_pause_btn:           'Mettre en pause',
  admin_resume_btn:          'Réactiver',
  admin_delete_btn:          'Supprimer',
  admin_status_active:       'Actif',
  admin_status_inactive:     'Inactif',
  admin_status_paused:       'En pause',
  admin_limit_decrease:      'Diminuer la limite d’univers',
  admin_limit_increase:      'Augmenter la limite d’univers',
  admin_confirm_delete_universe: 'Suppression définitive de l\'univers "${name}" et de tout son contenu.\nTapez son nom pour confirmer :',
  admin_confirm_pause:       'Mettre l\'univers "${name}" en pause ?',
  admin_confirm_resume:      'Réactiver l\'univers "${name}" ?',
  toast_admin_limit_saved:   'Limite d\'univers mise à jour.',
  toast_admin_universe_paused:   'Univers mis en pause.',
  toast_admin_universe_resumed:  'Univers réactivé.',
  toast_admin_universe_deleted:  'Univers supprimé.',
  toast_admin_action_error:  'Erreur : ${message}',
  admin_card_news:           'Nouveautés',
  admin_news_lang_fr:        'Français',
  admin_news_lang_en:        'English',
  admin_news_title_ph:       'Titre',
  admin_news_content_ph:     'Contenu (markdown)',
  admin_news_title_en_ph:    'Titre (anglais)',
  admin_news_content_en_ph:  'Contenu (markdown, anglais)',
  admin_news_save_btn:       'Publier',
  admin_news_update_btn:     'Enregistrer',
  admin_news_cancel_btn:     'Annuler',
  admin_news_edit_btn:       'Modifier',
  admin_news_delete_btn:     'Supprimer',
  admin_news_confirm_delete: 'Supprimer la nouveauté "${title}" ?',
  admin_news_empty:          'Aucune nouveauté publiée.',
  admin_news_missing_fields: 'Titre et contenu obligatoires.',
  toast_admin_news_saved:    'Nouveauté enregistrée.',
  toast_admin_news_deleted:  'Nouveauté supprimée.',
  admin_ai_title:            'Assistant IA — Mistral',
  admin_ai_hint:             'La configuration est partagée par les MJ et propriétaires. La clé est stockée chiffrée dans Supabase Vault et n’est jamais renvoyée au navigateur après son enregistrement.',
  admin_ai_model_label:      'Modèle Mistral',
  admin_ai_model_ph:         'mistral-small-latest',
  admin_ai_key_label:        'Clé API Mistral',
  admin_ai_key_ph:           'Laisser vide pour conserver la clé actuelle',
  admin_ai_save_btn:         'Enregistrer',
  admin_ai_clear_btn:        'Retirer la clé',
  admin_ai_configured:       'API Mistral configurée — modèle : ${model}',
  admin_ai_missing:          'Clé API Mistral non configurée.',
  admin_ai_missing_model:    'Saisissez un identifiant de modèle.',
  admin_ai_saved:            'Configuration Mistral enregistrée.',
  admin_ai_cleared:          'Clé Mistral retirée.',
  admin_ai_confirm_clear:    'Retirer la clé Mistral ? Les assistants ne pourront plus répondre.',
  admin_ai_reasoning_label:  'Effort de raisonnement (modèles Mistral 5)',
  admin_ai_reasoning_default: 'Défaut serveur',
  admin_ai_reasoning_low:    'Faible (low)',
  admin_ai_reasoning_high:   'Élevé (high)',
  admin_ai_reasoning_max:    'Maximum (max)',
  admin_ai_reasoning_hint:   'Pour mistral-5-flash et mistral-5-nano, l’API refuse le paramètre temperature : il est omis et cet effort contrôle le raisonnement. Sans effet sur les autres modèles.',
  admin_tab_users:           'Utilisateurs',
  admin_tab_universes:       'Univers',
  admin_tab_content:         'Contenu du site',
  admin_tab_ai:              'Assistant IA',
  admin_tab_maintenance:     'Maintenance',
  admin_ai_prompt_title:     'Consignes système',
  admin_ai_prompt_label:     'Consignes envoyées au modèle',
  admin_ai_prompt_hint:      'Ce texte devient le message système de chaque réponse. Enregistrez-le, puis testez-le dans une conversation de l’assistant. Les règles techniques de lecture seule restent appliquées par Camply.',
  admin_ai_prompt_ph:        'Décrivez le rôle, le ton, la concision et la façon de traiter les faits et les idées…',
  admin_ai_prompt_save_btn:  'Enregistrer les consignes',
  admin_ai_prompt_missing:   'Les consignes système ne peuvent pas être vides.',
  admin_ai_prompt_too_long:  'Les consignes système sont limitées à 12 000 caractères.',
  admin_ai_prompt_saved:     'Consignes système enregistrées.',
  admin_ai_usage_title:      'Utilisation de l’assistant',
  admin_ai_usage_total:      '${count} requête(s) au total',
  admin_ai_usage_empty:      'Aucune requête enregistrée pour le moment.',
  admin_th_rank:             '#',
  admin_th_requests:         'Requêtes',
  admin_th_last_used:        'Dernière utilisation',
  admin_card_ai_30d:         'Assistant IA (30 j)',
  admin_ai_30d_total:        '${total} requête(s) au total',
});

Object.assign(TRANSLATIONS.en, {
  user_admin_panel:     'Admin panel',
  admin_back_btn:       '← Back',
  admin_title:          'Admin panel',
  admin_refresh_btn:    'Refresh',
  admin_card_objects:   'User objects',
  admin_card_universes: 'Universes',
  admin_card_storage:   'Storage (files)',
  admin_card_database:  'Database',
  admin_card_orphans:   'Orphan images',
  admin_card_users:          'Users',
  admin_card_universes_list: 'Universes',
  admin_card_users_total:    'Users (total)',
  admin_card_users_active:   'Active users (30 days)',
  admin_users_active_pct:    '${active} active in 30 days · ${pct}% of accounts',
  admin_purge_btn:      'Purge orphan files',
  admin_universes_active_paused: '${active} active · ${paused} paused',
  admin_orphans_count:  '${count} file(s) · ${size}',
  admin_purge_none:     'No orphan files.',
  admin_purge_done:     '${count} file(s) deleted (${size}).',
  admin_load_error:     'Error while loading statistics.',
  toast_admin_purge_done: 'Orphan files purged!',
  admin_search_users_ph:      'Search by name or email…',
  admin_search_universes_ph:  'Search by name or owner…',
  admin_no_results:           'No results.',
  admin_pagination_info:      'Page ${page}/${pages} · ${count} result(s)',
  admin_th_user:             'User',
  admin_th_user_status:      'Status (30d)',
  admin_th_last_seen:        'Last visit',
  admin_th_universes_owned:  'Owned universes',
  admin_th_objects:          'Objects',
  admin_th_universe_limit:   'Universe limit',
  admin_th_name:             'Name',
  admin_th_owner:            'Owner',
  admin_th_members:          'Members',
  admin_th_status:           'Status',
  admin_save_btn:            'Save',
  admin_pause_btn:           'Pause',
  admin_resume_btn:          'Resume',
  admin_delete_btn:          'Delete',
  admin_status_active:       'Active',
  admin_status_inactive:     'Inactive',
  admin_status_paused:       'Paused',
  admin_limit_decrease:      'Decrease universe limit',
  admin_limit_increase:      'Increase universe limit',
  admin_confirm_delete_universe: 'This will permanently delete the universe "${name}" and all its content.\nType its name to confirm:',
  admin_confirm_pause:       'Pause the universe "${name}"?',
  admin_confirm_resume:      'Resume the universe "${name}"?',
  toast_admin_limit_saved:   'Universe limit updated.',
  toast_admin_universe_paused:   'Universe paused.',
  toast_admin_universe_resumed:  'Universe resumed.',
  toast_admin_universe_deleted:  'Universe deleted.',
  toast_admin_action_error:  'Error: ${message}',
  admin_card_news:           "What's new",
  admin_news_lang_fr:        'Français',
  admin_news_lang_en:        'English',
  admin_news_title_ph:       'Title (French)',
  admin_news_content_ph:     'Content (markdown, French)',
  admin_news_title_en_ph:    'Title (English)',
  admin_news_content_en_ph:  'Content (markdown, English)',
  admin_news_save_btn:       'Publish',
  admin_news_update_btn:     'Save',
  admin_news_cancel_btn:     'Cancel',
  admin_news_edit_btn:       'Edit',
  admin_news_delete_btn:     'Delete',
  admin_news_confirm_delete: 'Delete the news item "${title}"?',
  admin_news_empty:          'No news published yet.',
  admin_news_missing_fields: 'Title and content are required.',
  toast_admin_news_saved:    'News item saved.',
  toast_admin_news_deleted:  'News item deleted.',
  admin_ai_title:            'AI assistant — Mistral',
  admin_ai_hint:             'This configuration is shared by GMs and universe owners. The key is encrypted in Supabase Vault and is never returned to the browser after saving.',
  admin_ai_model_label:      'Mistral model',
  admin_ai_model_ph:         'mistral-small-latest',
  admin_ai_key_label:        'Mistral API key',
  admin_ai_key_ph:           'Leave blank to keep the current key',
  admin_ai_save_btn:         'Save',
  admin_ai_clear_btn:        'Remove key',
  admin_ai_configured:       'Mistral API configured — model: ${model}',
  admin_ai_missing:          'Mistral API key is not configured.',
  admin_ai_missing_model:    'Enter a model ID.',
  admin_ai_saved:            'Mistral configuration saved.',
  admin_ai_cleared:          'Mistral key removed.',
  admin_ai_confirm_clear:    'Remove the Mistral key? Assistants will no longer respond.',
  admin_ai_reasoning_label:  'Reasoning effort (Mistral 5 models)',
  admin_ai_reasoning_default: 'Server default',
  admin_ai_reasoning_low:    'Low (low)',
  admin_ai_reasoning_high:   'High (high)',
  admin_ai_reasoning_max:    'Maximum (max)',
  admin_ai_reasoning_hint:   'For mistral-5-flash and mistral-5-nano, the API rejects the temperature parameter: it is omitted and this effort controls reasoning. No effect on other models.',
  admin_tab_users:           'Users',
  admin_tab_universes:       'Universes',
  admin_tab_content:         'Site content',
  admin_tab_ai:              'AI assistant',
  admin_tab_maintenance:     'Maintenance',
  admin_ai_prompt_title:     'System instructions',
  admin_ai_prompt_label:     'Instructions sent to the model',
  admin_ai_prompt_hint:      'This text becomes the system message for every response. Save it, then test it in an assistant conversation. Camply still enforces its read-only technical rules.',
  admin_ai_prompt_ph:        'Describe the assistant role, tone, concision, and how to handle facts and ideas…',
  admin_ai_prompt_save_btn:  'Save instructions',
  admin_ai_prompt_missing:   'System instructions cannot be empty.',
  admin_ai_prompt_too_long:  'System instructions are limited to 12,000 characters.',
  admin_ai_prompt_saved:     'System instructions saved.',
  admin_ai_usage_title:      'Assistant usage',
  admin_ai_usage_total:      '${count} request(s) in total',
  admin_ai_usage_empty:      'No request recorded yet.',
  admin_th_rank:             '#',
  admin_th_requests:         'Requests',
  admin_th_last_used:        'Last used',
  admin_card_ai_30d:         'AI assistant (30 days)',
  admin_ai_30d_total:        '${total} request(s) in total',
});

const adminPanel = {

  _prevAppVisible: false,
  _lastOrphans: [],
  _users: [],
  _universes: [],
  _pageSize: 10,
  _usersSearch: '',
  _usersPage: 1,
  _usersTotalPages: 1,
  _universesSearch: '',
  _universesPage: 1,
  _universesTotalPages: 1,
  _news: [],
  _newsEditingId: null,
  _aiConfig: null,
  _activeTab: 'users',

  formatBytes(bytes) {
    if (!bytes) return '0 MB';
    const mb = bytes / (1024 * 1024);
    if (mb >= 1024) return (mb / 1024).toFixed(2) + ' GB';
    return mb.toFixed(1) + ' MB';
  },

  formatMegabytes(bytes) {
    const mb = (Number(bytes) || 0) / (1024 * 1024);
    return `${new Intl.NumberFormat(currentLang === 'fr' ? 'fr-FR' : 'en-GB', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(mb)} MB`;
  },

  formatDateTime(value) {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat(currentLang === 'fr' ? 'fr-FR' : 'en-GB', {
      dateStyle: 'short',
      timeStyle: 'short',
    }).format(date);
  },

  formatPercent(value) {
    const safeValue = Number.isFinite(value) ? value : 0;
    return new Intl.NumberFormat(currentLang === 'fr' ? 'fr-FR' : 'en-GB', {
      style: 'percent',
      maximumFractionDigits: 1,
    }).format(safeValue / 100);
  },

  // Affiché quand l'utilisateur courant est admin (fire-and-forget,
  // appelé après chaque connexion).
  async checkAndShowMenu() {
    const { data, error } = await sb.rpc('is_admin');
    if (error) { console.warn('is_admin:', error.message); return; }
    document.querySelectorAll('.admin-menu-item').forEach(el => el.style.display = data ? '' : 'none');
  },

  async open() {
    toggleUserMenu(false);
    this._prevAppVisible = document.getElementById('app').style.display !== 'none';
    document.getElementById('auth-screen').classList.remove('active');
    document.getElementById('universe-screen')?.classList.remove('active');
    document.getElementById('app').style.display = 'none';
    document.getElementById('admin-screen').classList.add('active');
    applyTranslations();
    await this.loadStats();
  },

  close() {
    document.getElementById('admin-screen').classList.remove('active');
    if (this._prevAppVisible) document.getElementById('app').style.display = 'flex';
    else showUniverseScreen();
  },

  async loadStats() {
    const loadingEl = document.getElementById('admin-loading');
    const contentEl = document.getElementById('admin-content');
    loadingEl.style.display = 'flex';
    contentEl.style.display = 'none';
    document.getElementById('admin-purge-result').textContent = '';

    // Le panneau admin est aussi le point de passage qui applique la
    // règle d'inactivité à tous les univers, quel que soit leur propriétaire.
    const pauseRes = await sb.rpc('admin_pause_stale_universes');
    if (pauseRes.error) console.error('admin_pause_stale_universes:', pauseRes.error);

    const [statsRes, usersRes, universesRes, newsRes, aiConfigRes, aiUsageRes] = await Promise.all([
      sb.rpc('admin_get_stats'),
      sb.rpc('admin_list_users'),
      sb.rpc('admin_list_universes'),
      sb.rpc('admin_list_news'),
      sb.rpc('admin_get_mistral_ai_config'),
      sb.rpc('admin_get_ai_assistant_usage', { p_limit: 5 }),
    ]);

    if (statsRes.error) {
      console.error('admin_get_stats:', statsRes.error);
      showToast(t('admin_load_error'));
      loadingEl.style.display = 'none';
      return;
    }
    this._renderStats(statsRes.data);

    if (usersRes.error) console.error('admin_list_users:', usersRes.error);
    else { this._users = usersRes.data || []; this._renderUsers(); }

    if (universesRes.error) console.error('admin_list_universes:', universesRes.error);
    else { this._universes = universesRes.data || []; this._renderUniverses(); }

    if (newsRes.error) console.error('admin_list_news:', newsRes.error);
    else { this._news = newsRes.data || []; this._renderNews(); }

    if (aiConfigRes.error) {
      console.error('admin_get_mistral_ai_config:', aiConfigRes.error);
      this._renderAIConfig(null);
    } else {
      this._aiConfig = aiConfigRes.data || null;
      this._renderAIConfig(this._aiConfig);
    }

    if (aiUsageRes.error) {
      console.error('admin_get_ai_assistant_usage:', aiUsageRes.error);
      this._renderAIUsage(null);
    } else {
      this._renderAIUsage(aiUsageRes.data);
    }

    await siteinfo.adminLoad();

    loadingEl.style.display = 'none';
    contentEl.style.display = 'flex';
    this.selectTab(this._activeTab);
  },

  selectTab(tab) {
    const buttons = [...document.querySelectorAll('.admin-tab[role="tab"]')];
    const panels = [...document.querySelectorAll('.admin-tab-panel[role="tabpanel"]')];
    if (!buttons.some(button => button.id === 'admin-tab-button-' + tab)) return;
    this._activeTab = tab;
    buttons.forEach(button => {
      const active = button.id === 'admin-tab-button-' + tab;
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
      button.classList.toggle('active', active);
    });
    panels.forEach(panel => {
      const active = panel.id === 'admin-tab-' + tab;
      panel.hidden = !active;
      panel.classList.toggle('active', active);
    });
  },

  handleTabKeydown(event) {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const buttons = [...document.querySelectorAll('.admin-tab[role="tab"]')];
    const current = buttons.indexOf(document.activeElement);
    if (current < 0 || !buttons.length) return;
    event.preventDefault();
    let next = current;
    if (event.key === 'ArrowLeft') next = (current - 1 + buttons.length) % buttons.length;
    if (event.key === 'ArrowRight') next = (current + 1) % buttons.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = buttons.length - 1;
    const tab = buttons[next].id.replace('admin-tab-button-', '');
    this.selectTab(tab);
    buttons[next].focus();
  },

  _renderStats(stats) {
    document.getElementById('admin-objects-total').textContent = stats.objects.total;
    document.getElementById('admin-objects-breakdown').innerHTML = `
      <span>${t('nav_characters')}: ${stats.objects.characters}</span>
      <span>${t('nav_chronicles')}: ${stats.objects.chronicles}</span>
      <span>${t('nav_documents')}: ${stats.objects.documents}</span>
      <span>${t('nav_campaigns')}: ${stats.objects.campaigns}</span>
      <span>${t('nav_map')}: ${stats.objects.maps}</span>`;

    document.getElementById('admin-universes-total').textContent = stats.universes.total;
    document.getElementById('admin-universes-breakdown').textContent = ti('admin_universes_active_paused', {
      active: stats.universes.active, paused: stats.universes.paused,
    });

    document.getElementById('admin-users-total-value').textContent = stats.users.total;
    document.getElementById('admin-users-active-breakdown').textContent = ti('admin_users_active_pct', {
      active: stats.users.active_30d,
      pct: stats.users.total ? Math.round((stats.users.active_30d / stats.users.total) * 100) : 0,
    });

    const storagePct = stats.storage.limit_bytes
      ? (stats.storage.bytes / stats.storage.limit_bytes) * 100
      : 0;
    document.getElementById('admin-storage-percent').textContent = this.formatPercent(storagePct);
    document.getElementById('admin-storage-value').textContent =
      `${this.formatMegabytes(stats.storage.bytes)} / ${this.formatMegabytes(stats.storage.limit_bytes)}`;
    const storageBar = document.getElementById('admin-storage-bar');
    storageBar.style.width = Math.min(100, storagePct) + '%';
    storageBar.classList.toggle('warning', storagePct >= 80);

    const dbPct = stats.database.limit_bytes
      ? (stats.database.bytes / stats.database.limit_bytes) * 100
      : 0;
    document.getElementById('admin-database-percent').textContent = this.formatPercent(dbPct);
    document.getElementById('admin-database-value').textContent =
      `${this.formatMegabytes(stats.database.bytes)} / ${this.formatMegabytes(stats.database.limit_bytes)}`;
    const dbBar = document.getElementById('admin-database-bar');
    dbBar.style.width = Math.min(100, dbPct) + '%';
    dbBar.classList.toggle('warning', dbPct >= 80);

    document.getElementById('admin-orphans-value').textContent = ti('admin_orphans_count', {
      count: stats.orphans.count, size: this.formatBytes(stats.orphans.bytes),
    });
  },

  // ── Pagination / recherche générique ────────────────────────────

  _paginate(items, page) {
    const totalPages = Math.max(1, Math.ceil(items.length / this._pageSize));
    const clampedPage = Math.min(Math.max(1, page), totalPages);
    const start = (clampedPage - 1) * this._pageSize;
    return { pageItems: items.slice(start, start + this._pageSize), page: clampedPage, totalPages };
  },

  _renderPagination(containerId, page, totalPages, count, onPrev, onNext) {
    const el = document.getElementById(containerId);
    if (!el) return;
    el.innerHTML = `
      <button class="btn-cancel admin-row-btn" ${page <= 1 ? 'disabled' : ''} onclick="${onPrev}">‹</button>
      <span>${ti('admin_pagination_info', { page, pages: totalPages, count })}</span>
      <button class="btn-cancel admin-row-btn" ${page >= totalPages ? 'disabled' : ''} onclick="${onNext}">›</button>`;
  },

  // ── Utilisateurs ──────────────────────────────────────────────

  onUsersSearch(value) {
    this._usersSearch = value;
    this._usersPage = 1;
    this._renderUsers();
  },

  usersPrevPage() {
    if (this._usersPage <= 1) return;
    this._usersPage--;
    this._renderUsers();
  },

  usersNextPage() {
    if (this._usersPage >= this._usersTotalPages) return;
    this._usersPage++;
    this._renderUsers();
  },

  _renderUsers() {
    const q = this._usersSearch.trim().toLowerCase();
    const filtered = q
      ? this._users.filter(u => (u.username || '').toLowerCase().includes(q) || (u.email || '').toLowerCase().includes(q))
      : this._users;

    const { pageItems, page, totalPages } = this._paginate(filtered, this._usersPage);
    this._usersPage = page;
    this._usersTotalPages = totalPages;

    const tbody = document.getElementById('admin-users-tbody');
    tbody.innerHTML = pageItems.length ? pageItems.map(u => `
      <tr>
        <td>
          <div class="admin-cell-title">${esc(u.username || '—')}</div>
          <div class="admin-cell-sub">${esc(u.email || '')}</div>
        </td>
        <td>
          <span class="admin-status-badge ${u.is_active ? 'active' : 'inactive'}">
            ${u.is_active ? t('admin_status_active') : t('admin_status_inactive')}
          </span>
        </td>
        <td>${esc(this.formatDateTime(u.last_seen_at))}</td>
        <td>${u.owned_universes}</td>
        <td>${u.objects_count}</td>
        <td>
          <div class="admin-limit-stepper">
            <button type="button" class="admin-stepper-btn" id="admin-limit-minus-${esc(u.user_id)}"
                    onclick="adminPanel.adjustUserLimit('${u.user_id}', -1)"
                    aria-label="${esc(t('admin_limit_decrease'))}" title="${esc(t('admin_limit_decrease'))}"
                    ${u.max_universes <= 0 ? 'disabled' : ''}>−</button>
            <input type="number" min="0" class="admin-input-mini" id="admin-limit-input-${esc(u.user_id)}"
                   value="${u.max_universes}" inputmode="numeric"
                   oninput="adminPanel.syncUserLimitControls('${u.user_id}')">
            <button type="button" class="admin-stepper-btn"
                    onclick="adminPanel.adjustUserLimit('${u.user_id}', 1)"
                    aria-label="${esc(t('admin_limit_increase'))}" title="${esc(t('admin_limit_increase'))}">+</button>
          </div>
        </td>
        <td>
          <button class="btn-cancel admin-row-btn" onclick="adminPanel.saveUserLimit('${u.user_id}')" data-i18n="admin_save_btn">Enregistrer</button>
        </td>
      </tr>`).join('') : `<tr><td colspan="7" class="admin-empty-row" data-i18n="admin_no_results">Aucun résultat.</td></tr>`;

    this._renderPagination('admin-users-pagination', page, totalPages, filtered.length,
      'adminPanel.usersPrevPage()', 'adminPanel.usersNextPage()');
  },

  adjustUserLimit(userId, delta) {
    const input = document.getElementById(`admin-limit-input-${userId}`);
    if (!input) return;
    const current = parseInt(input.value, 10);
    input.value = Math.max(0, (Number.isFinite(current) ? current : 0) + delta);
    this.syncUserLimitControls(userId);
  },

  syncUserLimitControls(userId) {
    const input = document.getElementById(`admin-limit-input-${userId}`);
    const minusBtn = document.getElementById(`admin-limit-minus-${userId}`);
    const value = parseInt(input?.value, 10);
    if (minusBtn) minusBtn.disabled = !Number.isFinite(value) || value <= 0;
  },

  async saveUserLimit(userId) {
    const input = document.getElementById(`admin-limit-input-${userId}`);
    const value = parseInt(input?.value, 10);
    if (!Number.isFinite(value) || value < 0) return;

    const { error } = await sb.rpc('admin_set_user_max_universes', { p_user_id: userId, p_max_universes: value });
    if (error) {
      showToast(ti('toast_admin_action_error', { message: error.message }));
      return;
    }
    const user = this._users.find(u => u.user_id === userId);
    if (user) user.max_universes = value;
    showToast(t('toast_admin_limit_saved'));
  },

  // ── Univers ───────────────────────────────────────────────────

  onUniversesSearch(value) {
    this._universesSearch = value;
    this._universesPage = 1;
    this._renderUniverses();
  },

  universesPrevPage() {
    if (this._universesPage <= 1) return;
    this._universesPage--;
    this._renderUniverses();
  },

  universesNextPage() {
    if (this._universesPage >= this._universesTotalPages) return;
    this._universesPage++;
    this._renderUniverses();
  },

  _renderUniverses() {
    const q = this._universesSearch.trim().toLowerCase();
    const filtered = q
      ? this._universes.filter(u => (u.name || '').toLowerCase().includes(q) || (u.owner_username || '').toLowerCase().includes(q))
      : this._universes;

    const { pageItems, page, totalPages } = this._paginate(filtered, this._universesPage);
    this._universesPage = page;
    this._universesTotalPages = totalPages;

    const tbody = document.getElementById('admin-universes-tbody');
    tbody.innerHTML = pageItems.length ? pageItems.map(u => `
      <tr>
        <td class="admin-cell-title">${esc(u.name)}</td>
        <td>${esc(u.owner_username || '—')}</td>
        <td>${u.member_count}</td>
        <td>${u.objects_count}</td>
        <td>
          <span class="admin-status-badge ${u.paused_at ? 'paused' : 'active'}">
            ${u.paused_at ? t('admin_status_paused') : t('admin_status_active')}
          </span>
        </td>
        <td class="admin-row-actions">
          <button class="btn-cancel admin-row-btn" onclick="adminPanel.togglePauseUniverse('${u.universe_id}')">
            ${u.paused_at ? t('admin_resume_btn') : t('admin_pause_btn')}
          </button>
          <button class="btn-danger-outline admin-row-btn" onclick="adminPanel.deleteUniverseAsAdmin('${u.universe_id}')" data-i18n="admin_delete_btn">Supprimer</button>
        </td>
      </tr>`).join('') : `<tr><td colspan="6" class="admin-empty-row" data-i18n="admin_no_results">Aucun résultat.</td></tr>`;

    this._renderPagination('admin-universes-pagination', page, totalPages, filtered.length,
      'adminPanel.universesPrevPage()', 'adminPanel.universesNextPage()');
  },

  async togglePauseUniverse(universeId) {
    const universe = this._universes.find(u => u.universe_id === universeId);
    if (!universe) return;

    if (universe.paused_at) {
      if (!confirm(ti('admin_confirm_resume', { name: universe.name }))) return;
      const { error } = await sb.rpc('admin_resume_universe', { p_universe_id: universeId });
      if (error) { showToast(ti('toast_admin_action_error', { message: error.message })); return; }
      showToast(t('toast_admin_universe_resumed'));
    } else {
      if (!confirm(ti('admin_confirm_pause', { name: universe.name }))) return;
      const { error } = await sb.rpc('admin_pause_universe', { p_universe_id: universeId });
      if (error) { showToast(ti('toast_admin_action_error', { message: error.message })); return; }
      showToast(t('toast_admin_universe_paused'));
    }
    await this.loadStats();
  },

  async deleteUniverseAsAdmin(universeId) {
    const universe = this._universes.find(u => u.universe_id === universeId);
    if (!universe) return;

    const typed = prompt(ti('admin_confirm_delete_universe', { name: universe.name }));
    if ((typed || '').trim().toLowerCase() !== universe.name.toLowerCase()) return;

    const { data: illustrationUrls, error } = await sb.rpc('admin_delete_universe', { p_universe_id: universeId });
    if (error) { showToast(ti('toast_admin_action_error', { message: error.message })); return; }

    // Nettoyage du storage en best-effort : la ligne univers est déjà supprimée
    // (même logique que confirmDeleteUniverse() côté propriétaire).
    const charPaths = [...new Set((illustrationUrls || [])
      .map(u => _extractStoragePath(u, 'character-illustrations'))
      .filter(Boolean))];
    if (charPaths.length) {
      sb.storage.from('character-illustrations').remove(charPaths)
        .catch(e => console.warn('Nettoyage storage character-illustrations:', e));
    }
    const mapPaths = [...new Set((illustrationUrls || [])
      .map(u => _extractStoragePath(u, 'map-images'))
      .filter(Boolean))];
    if (mapPaths.length) {
      sb.storage.from('map-images').remove(mapPaths)
        .catch(e => console.warn('Nettoyage storage map-images:', e));
    }
    // Filet de sécurité : rattrape les fichiers de carte non référencés en base.
    sb.storage.from('map-images').list(universeId).then(({ data }) => {
      const paths = (data || []).map(f => `${universeId}/${f.name}`);
      if (paths.length) {
        sb.storage.from('map-images').remove(paths)
          .catch(e => console.warn('Nettoyage storage map-images (filet de sécurité):', e));
      }
    }).catch(e => console.warn('Listage storage map-images:', e));

    showToast(t('toast_admin_universe_deleted'));
    await this.loadStats();
  },

  // ── Purge des illustrations orphelines ───────────────────────
  async purgeOrphans() {
    const btn = document.getElementById('admin-purge-btn');
    const resultEl = document.getElementById('admin-purge-result');
    resultEl.textContent = '';
    btn.disabled = true;

    const { data, error } = await sb.rpc('admin_list_orphan_illustrations');
    if (error) {
      showToast(t('admin_load_error') + ' ' + error.message);
      btn.disabled = false;
      return;
    }

    const orphans = data || [];
    if (!orphans.length) {
      resultEl.textContent = t('admin_purge_none');
      btn.disabled = false;
      return;
    }

    const totalBytes = orphans.reduce((sum, o) => sum + (o.size_bytes || 0), 0);
    if (!confirm(ti('confirm_cleanup_orphans', { count: orphans.length, size: (totalBytes / (1024 * 1024)).toFixed(1) }))) {
      btn.disabled = false;
      return;
    }

    const pathsByBucket = {};
    orphans.forEach(o => { (pathsByBucket[o.bucket_id] ||= []).push(o.path); });

    let deletedCount = 0;
    for (const [bucketId, paths] of Object.entries(pathsByBucket)) {
      const { data: removed, error: rmError } = await sb.storage.from(bucketId).remove(paths);
      if (rmError) { console.warn('Purge storage', bucketId, rmError); continue; }
      deletedCount += (removed || []).length;
    }

    resultEl.textContent = ti('admin_purge_done', { count: deletedCount, size: (totalBytes / (1024 * 1024)).toFixed(1) });
    showToast(t('toast_admin_purge_done'));
    btn.disabled = false;
    await this.loadStats();
  },

  // ── Nouveautés ────────────────────────────────────────────────
  // Rédigées en markdown, rendues côté client dans la modale
  // whatsnew.js à la connexion (cf. sql/45_whatsnew.sql).

  _toLocalDatetimeInputValue(dateStr) {
    const d = new Date(dateStr);
    const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0, 16);
  },

  _renderNews() {
    const listEl = document.getElementById('admin-news-list');
    const locale = currentLang === 'en' ? 'en-US' : 'fr-FR';
    listEl.innerHTML = this._news.length ? this._news.map(n => `
      <div class="admin-news-item">
        <div>
          <div class="admin-news-item-title">${esc(n.title)}</div>
          <div class="admin-news-item-date">${new Date(n.published_at).toLocaleString(locale)}</div>
        </div>
        <div class="admin-news-item-actions">
          <button class="btn-cancel admin-row-btn" onclick="adminPanel.editNews('${n.id}')" data-i18n="admin_news_edit_btn">Modifier</button>
          <button class="btn-danger-outline admin-row-btn" onclick="adminPanel.deleteNews('${n.id}')" data-i18n="admin_news_delete_btn">Supprimer</button>
        </div>
      </div>`).join('') : `<div class="admin-empty-row" data-i18n="admin_news_empty">Aucune nouveauté publiée.</div>`;
  },

  _renderAIConfig(config, { preservePrompt = false } = {}) {
    const modelInput = document.getElementById('admin-ai-model');
    const keyInput = document.getElementById('admin-ai-api-key');
    const promptInput = document.getElementById('admin-ai-system-prompt');
    const effortSelect = document.getElementById('admin-ai-reasoning-effort');
    const status = document.getElementById('admin-ai-status');
    if (modelInput) {
      const model = config?.model || 'mistral-small-latest';
      // Conserve les éventuels modèles hors liste déjà enregistrés en base.
      if (![...modelInput.options].some((option) => option.value === model)) {
        modelInput.add(new Option(model, model));
      }
      modelInput.value = model;
    }
    if (keyInput) keyInput.value = '';
    if (promptInput && !preservePrompt) promptInput.value = config?.system_prompt || '';
    if (effortSelect) effortSelect.value = config?.reasoning_effort || '';
    this.updateReasoningEffortState();
    if (status) {
      status.textContent = config?.configured
        ? ti('admin_ai_configured', { model: config.model || 'mistral-small-latest' })
        : t('admin_ai_missing');
      status.classList.toggle('error', !config?.configured);
    }
  },

  // Le sélecteur d'effort de raisonnement ne concerne que les modèles Mistral 5.
  updateReasoningEffortState() {
    const modelInput = document.getElementById('admin-ai-model');
    const effortSelect = document.getElementById('admin-ai-reasoning-effort');
    if (effortSelect) effortSelect.disabled = !/^mistral-5/i.test(modelInput?.value || '');
  },

  _renderAIUsage(usage) {

    const totalEl = document.getElementById('admin-ai-usage-total');
    const tbody = document.getElementById('admin-ai-usage-tbody');

    // KPI « requêtes assistant sur 30 jours » de la grille d'indicateurs.
    const kpiValue = document.getElementById('admin-ai-30d-value');
    const kpiBreakdown = document.getElementById('admin-ai-30d-breakdown');
    if (kpiValue) kpiValue.textContent = usage ? (usage.requests_30d ?? 0) : '—';
    if (kpiBreakdown) kpiBreakdown.textContent = usage ? ti('admin_ai_30d_total', { total: usage.total_requests ?? 0 }) : '';

    if (!totalEl || !tbody) return;

    const top = Array.isArray(usage?.top_users) ? usage.top_users : [];
    totalEl.textContent = ti('admin_ai_usage_total', { count: usage?.total_requests ?? 0 });

    tbody.innerHTML = top.length ? top.map((u, i) => `
      <tr>
        <td>${i + 1}</td>
        <td>
          <div class="admin-cell-title">${esc(u.username || '—')}</div>
          <div class="admin-cell-sub">${esc(u.email || '')}</div>
        </td>
        <td class="admin-cell-mono">${u.requests}</td>
        <td>${esc(this.formatDateTime(u.last_used_at))}</td>
      </tr>`).join('') : `<tr><td colspan="4" class="admin-empty-row" data-i18n="admin_ai_usage_empty">Aucune requête enregistrée pour le moment.</td></tr>`;
  },

  async saveAIConfig(clearKey = false) {
    const model = document.getElementById('admin-ai-model')?.value.trim() || '';
    const apiKey = document.getElementById('admin-ai-api-key')?.value.trim() || '';
    const reasoningEffort = document.getElementById('admin-ai-reasoning-effort')?.value || '';
    if (!model) { showToast(t('admin_ai_missing_model')); return; }
    if (clearKey && !confirm(t('admin_ai_confirm_clear'))) return;

    const status = document.getElementById('admin-ai-status');
    if (status) { status.textContent = t('loading'); status.classList.remove('error'); }
    const { data, error } = await sb.rpc('admin_save_mistral_ai_config', {
      p_model: model,
      p_api_key: apiKey || null,
      p_clear_api_key: !!clearKey,
      p_reasoning_effort: reasoningEffort,
    });
    if (error) {
      if (status) { status.textContent = error.message || t('admin_load_error'); status.classList.add('error'); }
      return;
    }
    this._aiConfig = data || null;
    this._renderAIConfig(this._aiConfig, { preservePrompt: true });
    showToast(t(clearKey ? 'admin_ai_cleared' : 'admin_ai_saved'));
  },

  async saveAISystemPrompt() {
    const promptInput = document.getElementById('admin-ai-system-prompt');
    const status = document.getElementById('admin-ai-prompt-status');
    const systemPrompt = promptInput?.value.trim() || '';
    if (!systemPrompt) {
      if (status) { status.textContent = t('admin_ai_prompt_missing'); status.classList.add('error'); }
      return;
    }
    if (systemPrompt.length > 12000) {
      if (status) { status.textContent = t('admin_ai_prompt_too_long'); status.classList.add('error'); }
      return;
    }

    if (status) { status.textContent = t('loading'); status.classList.remove('error'); }
    const { data, error } = await sb.rpc('admin_save_ai_system_prompt', {
      p_system_prompt: systemPrompt,
    });
    if (error) {
      if (status) { status.textContent = error.message || t('admin_load_error'); status.classList.add('error'); }
      return;
    }
    this._aiConfig = { ...(this._aiConfig || {}), system_prompt: data?.system_prompt || systemPrompt };
    if (status) { status.textContent = t('admin_ai_prompt_saved'); status.classList.remove('error'); }
  },

  clearAIKey() {
    return this.saveAIConfig(true);
  },

  editNews(id) {
    const item = this._news.find(n => n.id === id);
    if (!item) return;
    this._newsEditingId = id;
    document.getElementById('admin-news-editing-id').value = id;
    document.getElementById('admin-news-title').value = item.title;
    document.getElementById('admin-news-content').value = item.content_markdown;
    document.getElementById('admin-news-title-en').value = item.title_en || '';
    document.getElementById('admin-news-content-en').value = item.content_markdown_en || '';
    document.getElementById('admin-news-published-at').value = this._toLocalDatetimeInputValue(item.published_at);
    document.getElementById('admin-news-cancel-btn').style.display = '';
    document.getElementById('admin-news-save-btn').textContent = t('admin_news_update_btn');
    document.getElementById('admin-news-title').scrollIntoView({ behavior: 'smooth', block: 'center' });
  },

  cancelNewsEdit() {
    this._newsEditingId = null;
    document.getElementById('admin-news-editing-id').value = '';
    document.getElementById('admin-news-title').value = '';
    document.getElementById('admin-news-content').value = '';
    document.getElementById('admin-news-title-en').value = '';
    document.getElementById('admin-news-content-en').value = '';
    document.getElementById('admin-news-published-at').value = '';
    document.getElementById('admin-news-cancel-btn').style.display = 'none';
    document.getElementById('admin-news-save-btn').textContent = t('admin_news_save_btn');
  },

  async saveNews() {
    const title = document.getElementById('admin-news-title').value.trim();
    const content = document.getElementById('admin-news-content').value.trim();
    const titleEn = document.getElementById('admin-news-title-en').value.trim();
    const contentEn = document.getElementById('admin-news-content-en').value.trim();
    const publishedInput = document.getElementById('admin-news-published-at').value;
    if (!title || !content) { showToast(t('admin_news_missing_fields')); return; }

    const publishedAt = publishedInput ? new Date(publishedInput).toISOString() : new Date().toISOString();
    const editingId = this._newsEditingId;

    const { error } = editingId
      ? await sb.rpc('admin_update_news', { p_id: editingId, p_title: title, p_content_markdown: content, p_title_en: titleEn, p_content_markdown_en: contentEn, p_published_at: publishedAt })
      : await sb.rpc('admin_create_news', { p_title: title, p_content_markdown: content, p_title_en: titleEn, p_content_markdown_en: contentEn, p_published_at: publishedAt });

    if (error) { showToast(ti('toast_admin_action_error', { message: error.message })); return; }
    showToast(t('toast_admin_news_saved'));
    this.cancelNewsEdit();
    await this.loadStats();
  },

  async deleteNews(id) {
    const item = this._news.find(n => n.id === id);
    if (!item) return;
    if (!confirm(ti('admin_news_confirm_delete', { title: item.title }))) return;

    const { error } = await sb.rpc('admin_delete_news', { p_id: id });
    if (error) { showToast(ti('toast_admin_action_error', { message: error.message })); return; }
    showToast(t('toast_admin_news_deleted'));
    if (this._newsEditingId === id) this.cancelNewsEdit();
    await this.loadStats();
  },
};
