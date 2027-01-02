// Camply — assistant conversationnel en lecture seule.
// Les données restent dans le navigateur pour la recherche RAG; seuls les
// extraits pertinents et l'historique récent sont envoyés à l'API choisie.

const assistant = (() => {
  const state = {
    conversation: [],
    scope: 'universe',
    universeId: null,
    sending: false,
    generation: 0,
    controller: null,
    configured: false,
    model: '',
    openQueryCursor: Math.floor(Math.random() * 10000),
  };

  const STOP_WORDS = new Set((
    'a à au aux avec ce ces dans de des du elle en et eux il je la le les leur lui ma mais me même mes moi mon ne nos notre nous on ou par pas pour qu que quelle quelles quels qui sa sans se ses son sur ta te tes toi ton tu un une vos votre vous y ' +
    'the a an and are as at be by for from has have he her hers him his i in is it its me my of on or our ours she that the their theirs them they this those to was we were what when where which who will with you your yours ' +
    'propose proposer idée idées scenario scénarios aide aide moi peux peut comment est sont faire dans univers campagne donne donner give idea ideas suggestions suggest brainstorm'
  ).split(/\s+/).map(normalize));

  const FOLLOW_UP_WORDS = new Set((
    'et aussi alors donc ainsi ensuite encore lui elle il eux celui celle ceux celles ca ce cette ces ' +
    'lequel laquelle lesquels lesquelles'
  ).split(/\s+/).map(normalize));

  function normalize(value) {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function isScenarioIdeationQuestion(question) {
    const words = new Set(normalize(question).split(' '));
    const mentionsScenario = ['scenario', 'scenarios'].some(word => words.has(word));
    const asksForIdeas = [
      'idee', 'idees', 'propose', 'proposer', 'suggestion', 'suggestions',
      'inspiration', 'inspirations', 'imagine', 'imaginer', 'invente',
      'inventer', 'donne', 'donner', 'idea', 'ideas', 'suggest',
    ].some(word => words.has(word));
    return mentionsScenario && asksForIdeas;
  }

  function textValue(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'string') return value.trim();
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (Array.isArray(value)) {
      return value.map(textValue).filter(Boolean).join('; ');
    }
    if (typeof value === 'object') {
      return Object.entries(value)
        .map(([key, child]) => {
          if (key.startsWith('_') || child === null || child === undefined || child === '') return '';
          const rendered = textValue(child);
          return rendered ? key.replace(/[_-]+/g, ' ') + ': ' + rendered : '';
        })
        .filter(Boolean)
        .join('\n');
    }
    return '';
  }

  function cleanMarkdown(value) {
    return String(value || '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/<[^>]*>/g, ' ')
      .trim();
  }

  function addChunks(chunks, title, kind, value) {
    const body = cleanMarkdown(value);
    const full = [title, body].filter(Boolean).join('\n\n').trim();
    if (!full) return;

    const sourceStart = chunks.length;
    const sourceKey = 'source-' + sourceStart;
    let start = 0;
    while (start < full.length) {
      let end = Math.min(start + 1000, full.length);
      if (end < full.length) {
        const paragraphEnd = full.lastIndexOf('\n\n', end);
        const wordEnd = full.lastIndexOf(' ', end);
        if (paragraphEnd > start + 500) end = paragraphEnd;
        else if (wordEnd > start + 500) end = wordEnd;
      }
      const content = full.slice(start, end).trim();
      if (content) {
        chunks.push({
          title,
          kind,
          content,
          // Chaque fragment doit pouvoir être retrouvé par le titre de sa source,
          // même si la question ne contient pas de mot présent dans sa suite.
          normalized: normalize([title, content].filter(Boolean).join('\n\n')),
          sourceContent: full,
          sourceKey,
          chunkIndex: chunks.length - sourceStart,
        });
      }
      if (end >= full.length) break;
      start = Math.max(start + 1, end - 100);
    }

    const chunkCount = chunks.length - sourceStart;
    for (let index = sourceStart; index < chunks.length; index += 1) {
      chunks[index].chunkCount = chunkCount;
    }
  }

  async function loadAccessibleCharacterSecrets(characters) {
    const characterIds = [...new Set((characters || [])
      .map(character => character?._db_id || character?.id)
      .filter(Boolean))];
    if (!characterIds.length) return {};

    // Les mêmes filtres que loadCharSecret, complétés par la RLS, garantissent
    // que seuls les secrets lisibles par l'utilisateur connecté sont retournés.
    const { data, error } = await sb
      .from('character_secrets')
      .select('character_id, content')
      .eq('universe_id', currentUniverse.id)
      .eq('user_id', currentUser.id)
      .in('character_id', characterIds);
    if (error) throw new Error(error.message || t('assistant_context_unavailable'));

    return (data || []).reduce((secrets, row) => {
      if (row.content) secrets[row.character_id] = row.content;
      return secrets;
    }, {});
  }

  function buildCorpus(model, selectedCampaign, accessibleSecrets = {}) {
    const chunks = [];
    addChunks(chunks, 'Univers : ' + (currentUniverse?.name || ''), 'universe', currentUniverse?.description || '');
    if (selectedCampaign) {
      addChunks(
        chunks,
        'Campagne : ' + (selectedCampaign.title || t('search_untitled')),
        'campaign',
        selectedCampaign.description || ''
      );
    }

    (model.allChars || []).forEach(character => {
      const characterId = character?._db_id || character?.id;
      const secret = characterId ? accessibleSecrets[characterId] : '';
      const fields = {};
      Object.entries(character || {}).forEach(([key, value]) => {
        if (key.startsWith('_') || [
          'id', 'user_id', 'universe_id', 'is_public', 'share_code',
          'illustration_url', 'illustration_position', 'created_at', 'updated_at',
          'secret',
        ].includes(key)) return;
        if (value !== null && value !== undefined && value !== '') fields[key] = value;
      });
      // Ne jamais reprendre un secret brut de la fiche : seul le secret
      // chargé avec les droits de l'utilisateur est ajouté ici.
      if (secret) fields.secret = secret;
      addChunks(chunks, 'Personnage : ' + (character.name || t('search_untitled')), 'character', textValue(fields));
    });

    (model.allChronicles || []).forEach(chronicle => {
      const entries = model.entriesByChronicle?.[chronicle.id] || [];
      addChunks(
        chunks,
        'Chronique : ' + (chronicle.title || t('search_untitled')),
        'chronicle',
        [
          chronicle.description || '',
          ...entries.map(entry => (entry.title ? 'Entrée : ' + entry.title + '\n' : '') + (entry.content || '')),
        ].filter(Boolean).join('\n\n')
      );
    });

    (model.allDocs || []).forEach(doc => {
      if (doc.ai_context_enabled === false) return;
      addChunks(chunks, 'Document : ' + (doc.title || t('search_untitled')), 'document', doc.content || '');
    });

    (model.mapItems || []).forEach(item => {
      const layer = item.layer || {};
      const mapName = (typeof maps !== 'undefined' && maps?.[layer.map_key]?.name) || layer.map_key || t('nav_map');
      const layerName = layer.name || (layer.is_default ? t('map_layer_default_name') : t('map_layer_unnamed'));
      const mapContext = ['Carte : ' + mapName, 'Couche : ' + layerName];
      (item.markers || []).forEach(marker => {
        const name = marker.name || t('search_untitled');
        const position = Number.isFinite(Number(marker.x)) && Number.isFinite(Number(marker.y))
          ? `Position relative à la carte : x=${Number(marker.x).toFixed(3)}, y=${Number(marker.y).toFixed(3)}`
          : '';
        addChunks(
          chunks,
          'Marqueur : ' + name + ' — ' + mapName + ' / ' + layerName,
          'map-marker',
          [...mapContext, 'Lieu : ' + name, position, marker.description ? 'Description : ' + marker.description : '']
            .filter(Boolean).join('\n')
        );
      });
      (item.areas || []).forEach(area => {
        const name = area.name || t('map_area_unnamed');
        addChunks(
          chunks,
          'Aire : ' + name + ' — ' + mapName + ' / ' + layerName,
          'map-area',
          [...mapContext, 'Aire : ' + name, area.description ? 'Description : ' + area.description : '']
            .filter(Boolean).join('\n')
        );
      });
    });

    return chunks;
  }

  function retrieve(chunks, question, previousQuestion = '') {
    const maxChunks = 7;
    function selectBalanced(rows, rotate = false) {
      const selected = [];
      const selectedIndexes = new Set();
      const groupsByKind = new Map();
      rows.forEach(row => {
        const kind = row.chunk.kind || 'other';
        if (!groupsByKind.has(kind)) groupsByKind.set(kind, []);
        groupsByKind.get(kind).push(row);
      });
      const groups = [...groupsByKind.values()];

      if (rotate) {
        // Broad questions have no useful relevance score. Rotate through
        // distinct sources within each kind. For scenario ideas, rows arrive
        // relevance-sorted, so this keeps the strongest source per kind while
        // rotating ties and sources without a lexical match.
        const offset = state.openQueryCursor++;
        const sourceGroups = groups.map(group => {
          const seenTitles = new Set();
          return group.filter(row => {
            if (seenTitles.has(row.chunk.title)) return false;
            seenTitles.add(row.chunk.title);
            return true;
          });
        });
        for (let depth = 0; selected.length < maxChunks; depth += 1) {
          let added = false;
          sourceGroups.forEach((group, groupIndex) => {
            if (selected.length >= maxChunks || !group.length) return;
            const available = group.filter(row => !selectedIndexes.has(row.index));
            if (!available.length) return;
            const bestScore = Number(available[0].score) || 0;
            const bestRows = available.filter(row => (Number(row.score) || 0) === bestScore);
            const row = bestRows[(offset + groupIndex + depth) % bestRows.length];
            selected.push(row);
            selectedIndexes.add(row.index);
            added = true;
          });
          if (!added) break;
        }
      } else {
        // Start with the strongest matching excerpt from each source type.
        for (const group of groups) {
          const row = group[0];
          selected.push(row);
          selectedIndexes.add(row.index);
          if (selected.length >= maxChunks) break;
        }

        // Use any remaining slots for the next strongest matching excerpts.
        for (const row of rows) {
          if (selected.length >= maxChunks) break;
          if (selectedIndexes.has(row.index)) continue;
          selected.push(row);
          selectedIndexes.add(row.index);
        }
      }
      return selected.map(row => row.chunk);
    }

    function withSourceContext(selected) {
      const expanded = [];
      const seen = new Set();
      const sourceOrder = [];
      const add = chunk => {
        const key = chunk.sourceKey
          ? chunk.sourceKey + ':' + chunk.chunkIndex + '/' + chunk.chunkCount
          : chunk;
        if (seen.has(key)) return;
        seen.add(key);
        expanded.push(chunk);
      };

      // Une source pertinente doit être envoyée comme un tout : sinon un mot-clé
      // absent du fragment de continuation peut faire perdre la fin d'une fiche.
      selected.forEach(chunk => {
        if (chunk.sourceKey && !sourceOrder.includes(chunk.sourceKey)) {
          sourceOrder.push(chunk.sourceKey);
        }
      });
      sourceOrder.forEach(sourceKey => {
        chunks
          .filter(chunk => chunk.sourceKey === sourceKey)
          .sort((a, b) => a.chunkIndex - b.chunkIndex)
          .forEach(add);
      });
      selected.forEach(chunk => {
        if (!chunk.sourceKey) add(chunk);
      });
      return expanded;
    }

    const ideaQuery = isScenarioIdeationQuestion(question);
    const normalizedQuestion = normalize(question);
    const termFilter = term => term.length > 2 && !STOP_WORDS.has(term);
    const currentTerms = [...new Set(normalizedQuestion.split(' ').filter(termFilter))];
    const currentTermSet = new Set(currentTerms);
    const isFollowUp = Boolean(previousQuestion) && normalizedQuestion.split(' ')
      .some(word => FOLLOW_UP_WORDS.has(word));
    const previousTerms = isFollowUp
      ? [...new Set(normalize(previousQuestion).split(' ').filter(termFilter))]
      : [];
    const termWeights = new Map();
    // La question courante compte double. Le contexte d'une question de suivi
    // sert à résoudre ses références, pas à remplacer son sujet.
    currentTerms.forEach(term => termWeights.set(term, 2));
    previousTerms.forEach(term => {
      if (!termWeights.has(term)) termWeights.set(term, 0.5);
    });
    const terms = [...termWeights.keys()];
    const queryText = isFollowUp ? [previousQuestion, question].filter(Boolean).join(' ') : question;
    const query = normalize(queryText);
    if (!chunks.length) return { context: '', sources: [] };

    if (!terms.length) {
      if (ideaQuery) {
        const fallback = selectBalanced(chunks.map((chunk, index) => ({ chunk, index })), true);
        return formatContext(withSourceContext(fallback));
      }
      return { context: '', sources: [] };
    }

    const documentFrequency = new Map();
    chunks.forEach(chunk => {
      const words = new Set(chunk.normalized.split(' '));
      terms.forEach(term => {
        if (words.has(term)) documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
      });
    });

    const scored = chunks.map((chunk, index) => {
      let score = 0;
      let currentScore = 0;
      terms.forEach(term => {
        const haystack = ' ' + chunk.normalized + ' ';
        const needle = ' ' + term + ' ';
        let count = 0;
        let position = haystack.indexOf(needle);
        while (position !== -1) {
          count += 1;
          position = haystack.indexOf(needle, position + needle.length);
        }
        if (count) {
          const frequency = documentFrequency.get(term) || 1;
          const inverseFrequency = Math.log(1 + (chunks.length + 1) / (frequency + 1));
          const contribution = (termWeights.get(term) || 1) * (1 + Math.log(count)) * inverseFrequency;
          score += contribution;
          if (currentTermSet.has(term)) currentScore += contribution;
        }
      });
      if (query && chunk.normalized.includes(query)) score += 4;
      return { chunk, index, score, currentScore };
    });

    if (ideaQuery) {
      const diverseRows = scored.sort((a, b) => b.score - a.score || a.index - b.index);
      return formatContext(withSourceContext(selectBalanced(diverseRows, true)));
    }

    const ranked = scored.filter(row => row.score > 0)
      .sort((a, b) => b.score - a.score || a.index - b.index);
    const currentRanked = ranked.filter(row => row.currentScore > 0);
    const relevantRows = currentRanked.length ? currentRanked : ranked;
    if (!relevantRows.length) return { context: '', sources: [] };

    return formatContext(withSourceContext(selectBalanced(relevantRows)));
  }

  function formatContext(chunks) {
    const groups = new Map();
    chunks.forEach(chunk => {
      const key = chunk.sourceKey || chunk.title;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(chunk);
    });

    const sources = [];
    const sections = [];
    let usedChars = 0;
    for (const groupChunks of groups.values()) {
      const first = groupChunks[0];
      const content = first.sourceContent ||
        groupChunks.map(chunk => chunk.content).join('\n\n---\n\n');
      const section = '[' + (sources.length + 1) + '] ' + content;
      // Ne jamais couper une source en plusieurs sections pour remplir le
      // budget. La première source pertinente est priorisée ; les autres sont
      // ajoutées seulement si elles tiennent dans la limite restante.
      if (usedChars + section.length > 7600 && sections.length) continue;
      sources.push({ title: first.title, kind: first.kind });
      sections.push(section);
      usedChars += section.length;
    }
    return { context: sections.join('\n\n---\n\n'), sources };
  }

  function selectedCampaign() {
    if (!state.scope.startsWith('campaign:')) return null;
    return campaigns?.[state.scope.slice('campaign:'.length)] || null;
  }

  function populateScopeSelect() {
    const select = document.getElementById('assistant-scope');
    if (!select) return;
    const previous = state.scope;
    select.replaceChildren();

    const universeOption = document.createElement('option');
    universeOption.value = 'universe';
    universeOption.textContent = t('assistant_scope_universe');
    select.appendChild(universeOption);

    Object.values(campaigns || {})
      .sort((a, b) => (a.title || '').localeCompare(b.title || ''))
      .forEach(campaign => {
        const option = document.createElement('option');
        option.value = 'campaign:' + campaign.id;
        option.textContent = campaign.title || t('search_untitled');
        select.appendChild(option);
      });

    if ([...select.options].some(option => option.value === previous)) select.value = previous;
    else select.value = 'universe';
    state.scope = select.value;
  }

  function renderConversation(focusLatestAssistant = false) {
    const container = document.getElementById('assistant-messages');
    if (!container) return;
    container.replaceChildren();

    if (!state.conversation.length) {
      const empty = document.createElement('div');
      empty.className = 'assistant-empty';
      empty.textContent = t('assistant_welcome');
      container.appendChild(empty);
      return;
    }

    state.conversation.forEach(message => {
      const row = document.createElement('article');
      row.className = 'assistant-message assistant-message-' + message.role;
      const header = document.createElement('div');
      header.className = 'assistant-message-header';
      const label = document.createElement('div');
      label.className = 'assistant-message-label';
      label.textContent = message.role === 'user' ? t('assistant_you') : t('assistant_name');
      header.appendChild(label);

      if (message.role === 'assistant') {
        const copyButton = document.createElement('button');
        copyButton.type = 'button';
        copyButton.className = 'assistant-copy-btn';
        copyButton.textContent = t('assistant_copy_markdown');
        copyButton.addEventListener('click', () => copyAssistantMarkdown(message.content, copyButton));
        header.appendChild(copyButton);
      }

      const body = document.createElement('div');
      body.className = 'assistant-message-body';
      if (message.role === 'assistant') body.replaceChildren(renderAssistantMarkdown(message.content));
      else body.textContent = message.content;
      row.append(header, body);

      if (message.truncated) {
        const notice = document.createElement('div');
        notice.className = 'assistant-message-truncated';
        notice.textContent = t('assistant_response_truncated');
        row.appendChild(notice);
      }

      if (message.role === 'assistant' && message.sources?.length) {
        const list = document.createElement('div');
        list.className = 'assistant-message-sources';
        const caption = document.createElement('span');
        caption.textContent = t('assistant_sources');
        list.appendChild(caption);
        message.sources.forEach((source, index) => {
          const item = document.createElement('span');
          item.className = 'assistant-source-chip';
          item.textContent = '[' + (index + 1) + '] ' + source.title;
          list.appendChild(item);
        });
        row.appendChild(list);
      }
      container.appendChild(row);
    });

    if (focusLatestAssistant && container.lastElementChild?.classList.contains('assistant-message-assistant')) {
      const latest = container.lastElementChild;
      const containerRect = container.getBoundingClientRect();
      const latestRect = latest.getBoundingClientRect();
      const paddingTop = Number.parseFloat(getComputedStyle(container).paddingTop) || 0;
      const contentTop = containerRect.top + container.clientTop + paddingTop;
      container.scrollTop += latestRect.top - contentTop;
    } else {
      container.scrollTop = container.scrollHeight;
    }
  }

  async function copyAssistantMarkdown(markdown, button) {
    try {
      await navigator.clipboard.writeText(String(markdown || ''));
      button.textContent = t('assistant_markdown_copied');
      button.classList.add('is-copied');
      window.setTimeout(() => {
        if (!button.isConnected) return;
        button.textContent = t('assistant_copy_markdown');
        button.classList.remove('is-copied');
      }, 1800);
    } catch (error) {
      if (typeof showToast === 'function') showToast(t('assistant_copy_failed'));
    }
  }

  function renderAssistantMarkdown(markdown) {
    if (typeof marked === 'undefined' || typeof marked.parse !== 'function') {
      return document.createTextNode(String(markdown || ''));
    }

    const template = document.createElement('template');
    template.innerHTML = marked.parse(String(markdown || ''), { breaks: true });
    const allowedTags = new Set([
      'A', 'BLOCKQUOTE', 'BR', 'CODE', 'DEL', 'EM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
      'HR', 'LI', 'OL', 'P', 'PRE', 'STRONG', 'TABLE', 'TBODY', 'TD', 'TH', 'THEAD', 'TR', 'UL',
    ]);
    const blockedTags = new Set([
      'EMBED', 'FORM', 'IFRAME', 'LINK', 'MATH', 'META', 'OBJECT', 'SCRIPT', 'STYLE', 'SVG', 'TEMPLATE',
    ]);

    function cleanNode(node) {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return null;

      const tagName = node.tagName.toUpperCase();
      if (blockedTags.has(tagName)) return null;
      const children = [...node.childNodes].map(cleanNode).filter(Boolean);
      if (!allowedTags.has(tagName)) {
        const fragment = document.createDocumentFragment();
        children.forEach(child => fragment.appendChild(child));
        return fragment;
      }

      const clean = document.createElement(tagName.toLowerCase());
      children.forEach(child => clean.appendChild(child));
      if (tagName === 'A') {
        const rawHref = node.getAttribute('href') || '';
        try {
          const url = new URL(rawHref, window.location.href);
          if (['http:', 'https:', 'mailto:'].includes(url.protocol)) {
            clean.setAttribute('href', url.href);
            if (url.protocol !== 'mailto:') {
              clean.setAttribute('target', '_blank');
              clean.setAttribute('rel', 'noopener noreferrer');
            }
          }
        } catch { /* conserve le texte du lien sans URL invalide */ }
      }
      return clean;
    }

    const fragment = document.createDocumentFragment();
    [...template.content.childNodes].map(cleanNode).filter(Boolean).forEach(node => fragment.appendChild(node));
    return fragment;
  }

  function setStatus(message, isError = false) {
    const status = document.getElementById('assistant-status');
    if (!status) return;
    status.textContent = message || '';
    status.classList.toggle('error', !!isError);
  }

  function updateControls() {
    const input = document.getElementById('assistant-question');
    const button = document.getElementById('assistant-send-btn');
    if (input) input.disabled = state.sending;
    if (button) button.disabled = state.sending;
  }

  function invalidatePendingRequest() {
    state.generation += 1;
    state.controller?.abort();
    state.controller = null;
    state.sending = false;
    updateControls();
  }

  function responseText(data) {
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === 'string') return content.trim();
    if (Array.isArray(content)) {
      return content.map(part => typeof part === 'string' ? part : (part?.text || '')).join('').trim();
    }
    return '';
  }

  function providerError(data, status) {
    const detail = data?.error?.message || data?.message || '';
    if (status === 401 || status === 403) return t('assistant_error_auth');
    if (status === 429) return t('assistant_error_quota');
    return t('assistant_error_provider') + (detail ? ' ' + detail : ' HTTP ' + status);
  }

  async function send(event) {
    event?.preventDefault();
    if (!isUniverseGM() || state.sending) return;

    const input = document.getElementById('assistant-question');
    const question = (input?.value || '').trim();
    if (!question) return;
    if (question.length > 10000) {
      setStatus(t('assistant_question_too_long'), true);
      return;
    }

    const requestGeneration = ++state.generation;
    state.sending = true;
    state.conversation.push({ role: 'user', content: question });
    if (input) input.value = '';
    renderConversation();
    setStatus(t('assistant_searching'));
    updateControls();

    try {
      const campaign = selectedCampaign();
      const exportContext = campaign
        ? { scope: 'campaign', campaign: { id: campaign.id, title: campaign.title || '', description: campaign.description || '' } }
        : { scope: 'universe', campaign: null };
      if (typeof _gatherExportModel !== 'function') {
        throw new Error(t('assistant_context_unavailable'));
      }
      const modelData = await _gatherExportModel(exportContext);
      if (requestGeneration !== state.generation) return;
      const accessibleSecrets = await loadAccessibleCharacterSecrets(modelData.allChars);
      if (requestGeneration !== state.generation) return;
      const corpus = buildCorpus(modelData, campaign, accessibleSecrets);
      const previousQuestions = state.conversation
        .filter(item => item.role === 'user')
        .slice(-2, -1)
        .map(item => item.content);
      const retrieved = retrieve(corpus, question, previousQuestions[0] || '');
      const contextSection = retrieved.context
        ? [t('assistant_context_label'), retrieved.context].join('\n')
        : t('assistant_no_context');
      const currentPrompt = [
        contextSection,
        '---',
        t('assistant_current_question_label'),
        question,
      ].join('\n\n');
      const history = state.conversation.slice(0, -1).slice(-7).map(item => ({
        role: item.role,
        content: item.content,
      }));

      setStatus(t('assistant_generating'));
      const controller = new AbortController();
      state.controller = controller;
      const timeout = setTimeout(() => controller.abort(), 60000);
      let result;
      try {
        result = await sb.functions.invoke('camply-assistant-proxy', {
          body: {
            universe_id: currentUniverse?.id,
            messages: [...history, { role: 'user', content: currentPrompt }],
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timeout);
      }

      if (result?.error) {
        const status = result.error.context?.status;
        if (status === 404) throw new Error(t('assistant_proxy_missing'));
        throw new Error(t('assistant_proxy_unavailable'));
      }
      if (requestGeneration !== state.generation) return;
      const envelope = result?.data || {};
      if (!envelope.ok) throw new Error(providerError(envelope.data, Number(envelope.status) || 502));
      const answer = responseText(envelope.data);
      if (!answer) throw new Error(t('assistant_empty_response'));
      state.conversation.push({
        role: 'assistant',
        content: answer,
        truncated: ['length', 'model_length'].includes(envelope.data?.choices?.[0]?.finish_reason),
        sources: retrieved.sources,
      });
      setStatus('');
    } catch (error) {
      if (requestGeneration !== state.generation) return;
      const message = error?.name === 'AbortError'
        ? t('assistant_timeout')
        : (error instanceof TypeError ? t('assistant_error_network') : (error?.message || t('assistant_error_network')));
      state.conversation.push({ role: 'assistant', content: message, sources: [] });
      setStatus(t('assistant_error_notice'), true);
    } finally {
      if (requestGeneration !== state.generation) return;
      state.controller = null;
      state.sending = false;
      updateControls();
      renderConversation(true);
      input?.focus();
    }
  }

  async function refreshConfigStatus(universeId) {
    const configStatus = document.getElementById('assistant-config-status');
    if (!configStatus) return;
    configStatus.textContent = t('assistant_config_loading');
    configStatus.classList.remove('error');
    const { data, error } = await sb.rpc('get_ai_assistant_status', { p_universe_id: universeId });
    if (currentUniverse?.id !== universeId || !document.getElementById('view-assistant')?.classList.contains('active')) return;
    if (error || !data) {
      state.configured = false;
      configStatus.textContent = t('assistant_config_error');
      configStatus.classList.add('error');
      return;
    }
    state.configured = !!data.configured;
    state.model = String(data.model || '');
    configStatus.textContent = state.configured
      ? t('assistant_config_ready') + ' ' + state.model
      : t('assistant_config_missing');
    configStatus.classList.toggle('error', !state.configured);
  }

  function open() {
    if (!isUniverseGM()) {
      showView('list');
      return;
    }
    if (state.universeId !== currentUniverse?.id) {
      invalidatePendingRequest();
      state.universeId = currentUniverse?.id || null;
      state.conversation = [];
      state.scope = 'universe';
    }
    populateScopeSelect();
    renderConversation();
    setStatus('');
    if (currentUniverse?.id) refreshConfigStatus(currentUniverse.id);
  }

  function changeScope(value) {
    invalidatePendingRequest();
    state.scope = value || 'universe';
    state.conversation = [];
    setStatus('');
    renderConversation();
  }

  function clearConversation() {
    invalidatePendingRequest();
    state.conversation = [];
    setStatus('');
    renderConversation();
  }

  function handleComposerKeydown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      send();
    }
  }

  function resetForSignOut() {
    invalidatePendingRequest();
    state.conversation = [];
    state.scope = 'universe';
    state.universeId = null;
    state.configured = false;
    state.model = '';
  }

  return {
    open,
    send,
    changeScope,
    clearConversation,
    handleComposerKeydown,
    resetForSignOut,
  };
})();
