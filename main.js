/* Tasks Companion — display-only task decorations. MIT License. */
const { Plugin, PluginSettingTab, Setting, setIcon, editorLivePreviewField, ItemView, MarkdownRenderer, Component, Notice, Menu } = require('obsidian');
const { ViewPlugin, Decoration, WidgetType, EditorView } = require('@codemirror/view');
const { syntaxTree } = require('@codemirror/language');
const TYPES = {
  '📅': ['Due', 'calendar'], '⏳': ['Scheduled', 'calendar-clock'],
  '🛫': ['Start', 'calendar-arrow-up'], '➕': ['Created', 'calendar-plus'],
  '✅': ['Done', 'calendar-check'], '❌': ['Cancelled', 'calendar-x']
};
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
function datePattern() { return /(📅|⏳|🛫|➕|✅|❌)\uFE0F?\s+(\d{4}-\d{2}-\d{2})(?![\w-])/gu; }
function idPattern() { return /[ \t]+🆔\uFE0F?[ \t]*[A-Za-z0-9_-]+(?=$|\s)/gu; }
function formatDate(iso) {
  const [y,m,d] = iso.split('-').map(Number);
  const date = new Date(0); date.setUTCHours(0,0,0,0); date.setUTCFullYear(y,m-1,d);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m-1 || date.getUTCDate() !== d) return null;
  return `${MONTHS[m-1]} ${String(d).padStart(2,'0')} ${String(y).padStart(4,'0')}`;
}
// Compare calendar days, avoiding daylight-saving differences in day length.
function localDay(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
}
function dueBand(iso, now = new Date()) {
  if (!formatDate(iso)) return 'other';
  const [y,m,d] = iso.split('-').map(Number);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = (Date.UTC(y,m-1,d) - today) / 86400000;
  if (days === 0) return 'today';
  if (days < 0) return 'other';
  if (days <= 3) return 'three-days';
  if (days <= 7) return 'week';
  const nextMonth = new Date(Date.UTC(now.getFullYear(), now.getMonth()+2, 0));
  nextMonth.setUTCDate(Math.min(now.getDate(), nextMonth.getUTCDate()));
  return Date.UTC(y,m-1,d) <= nextMonth.getTime() ? 'month' : 'other';
}
const editorViews = new Set();
function pill(doc, symbol, iso) {
  const el = doc.createElement('span');
  el.className = 'tvm-date-pill'; el.dataset.tvmType = TYPES[symbol][0].toLowerCase();
  el.dataset.tvmDate = iso;
  if (symbol === '📅' || symbol === '⏳') el.dataset.tvmDueBand = dueBand(iso);
  el.title = `${TYPES[symbol][0]}: ${iso}`;
  el.setAttribute('aria-label', `${TYPES[symbol][0]}: ${formatDate(iso)}`);
  const icon = doc.createElement('span'); icon.className = 'tvm-date-icon'; icon.setAttribute('aria-hidden','true');
  setIcon(icon, TYPES[symbol][1]); el.append(icon, doc.createTextNode(formatDate(iso)));
  return el;
}
class DateWidget extends WidgetType {
  constructor(symbol, iso) { super(); this.symbol = symbol; this.iso = iso; this.day = localDay(); }
  eq(other) { return other.symbol === this.symbol && other.iso === this.iso && other.day === this.day; }
  toDOM(view) { return pill(view.dom.ownerDocument, this.symbol, this.iso); }
  ignoreEvent() { return false; }
}
function excludedSyntax(state, pos) {
  let node = syntaxTree(state).resolveInner(pos, 1);
  while (node) {
    if (/code|frontmatter|comment|html|link|url/i.test(node.name)) return true;
    node = node.parent;
  }
  return false;
}
function decorations(view, hideTaskIds) {
  if (!view.state.field(editorLivePreviewField, false)) return Decoration.none;
  const ranges = [], seen = new Set();
  for (const visible of view.visibleRanges) {
    let line = view.state.doc.lineAt(visible.from);
    while (line.from <= visible.to) {
      if (!seen.has(line.number) && /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[[^\]]\]\s/.test(line.text)) {
        seen.add(line.number);
        for (const match of line.text.matchAll(datePattern())) {
          const from = line.from + match.index, to = from + match[0].length;
          if (!formatDate(match[2]) || excludedSyntax(view.state, from)) continue;
          // Reveal the complete token when the caret or a selection touches it.
          if (view.state.selection.ranges.some(r => r.from <= to && r.to >= from)) continue;
          ranges.push(Decoration.replace({widget: new DateWidget(match[1], match[2])}).range(from,to));
        }
        if (hideTaskIds) {
          for (const match of line.text.matchAll(idPattern())) {
            const from = line.from + match.index, to = from + match[0].length;
            if (excludedSyntax(view.state, from + match[0].indexOf('🆔'))) continue;
            if (view.state.selection.ranges.some(r => r.from <= to && r.to >= from)) continue;
            ranges.push(Decoration.replace({}).range(from, to));
          }
        }
      }
      if (line.to >= view.state.doc.length) break;
      line = view.state.doc.line(line.number + 1);
    }
  }
  return Decoration.set(ranges, true);
}
function taskExtension(plugin) {
  return ViewPlugin.fromClass(class {
    constructor(view) { this.view = view; editorViews.add(view); this.decorations = decorations(view, plugin.hideTaskIds); }
    destroy() { editorViews.delete(this.view); }
    update(update) {
      // Also react to Live Preview mode and syntax-parser state changes.
      this.decorations = decorations(update.view, plugin.hideTaskIds);
    }
  }, {decorations: v => v.decorations});
}
module.exports = class TasksCompanion extends Plugin {
  async onload() {
    this.settings = await this.loadData() ?? {};
    this.hideTaskIds = this.settings.hideTaskIds ?? true;
    this.sidebarViews = this.settings.sidebarViews ?? DEFAULT_TASK_VIEWS.map(view => ({...view}));
    this.excludedFolders = this.settings.excludedFolders ?? [];
    this.registerView(TASKS_VIEW, leaf => new TasksSidebar(leaf, this));
    this.addCommand({id: 'open-tasks-tab', name: 'Open Tasks tab', callback: () => this.openTasksTab()});
    this.addRibbonIcon('list-checks', 'Open Tasks Companion tab', () => this.openTasksTab());
    this.hiddenIds = new Set();
    this.addSettingTab(new TasksCompanionSettings(this.app, this));
    this.rendered = new Set(); this.pendingRoots = new Set(); this.frame = null;
    this.registerEditorExtension(taskExtension(this));
    this.registerDomEvent(this.app.workspace.containerEl, 'contextmenu',
      event => this.showCheckboxStyles(event), true);
    this.day = localDay();
    this.registerInterval(window.setInterval(() => {
      const day = localDay(); if (day === this.day) return;
      this.day = day;
      for (const view of editorViews) view.dispatch({});
      for (const el of this.rendered || []) {
        if (el.isConnected && el.dataset.tvmDueBand) el.dataset.tvmDueBand = dueBand(el.dataset.tvmDate);
      }
    }, 30000));
    this.registerMarkdownPostProcessor(el => this.decorate(el), 1000);
    this.app.workspace.onLayoutReady(() => {
      if (!this.rendered) return;
      const root = this.app.workspace.containerEl;
      root.classList.toggle('tvm-hide-task-ids', this.hideTaskIds);
      this.observer = new MutationObserver(records => {
        for (const record of records) {
          if (record.target.parentElement?.closest('.tvm-date-pill, .tvm-task-id')) continue;
          if (record.type === 'characterData') this.pendingRoots.add(record.target.parentElement);
          else for (const node of record.addedNodes) {
            if (node.nodeType === 1 && !node.matches('.tvm-date-pill, .tvm-task-id')) this.pendingRoots.add(node);
            else if (node.nodeType === 3 && !node.parentElement?.closest('.tvm-date-pill, .tvm-task-id')) this.pendingRoots.add(node.parentElement);
          }
        }
        if (this.pendingRoots.size && this.frame === null) this.frame = requestAnimationFrame(() => {
          this.frame = null;
          const roots = [...this.pendingRoots]; this.pendingRoots.clear();
          for (const el of roots) if (el?.isConnected) this.decorate(el);
          for (const el of this.rendered) if (!el.isConnected) this.rendered.delete(el);
          for (const el of this.hiddenIds) if (!el.isConnected) this.hiddenIds.delete(el);
        });
      });
      this.observer.observe(root, {childList:true, subtree:true, characterData:true});
      this.decorate(root);
    });
  }
  async showCheckboxStyles(event) {
    const checkbox = event.target.closest?.('input[type="checkbox"].task-list-item-checkbox');
    const lineElement = checkbox?.closest('.cm-line');
    if (!lineElement || checkbox.closest('.tvm-sidebar, .dataview, .plugin-tasks-query-result')) return;
    const cm = EditorView.findFromDOM(lineElement);
    if (!cm?.state.field(editorLivePreviewField, false)) return;

    const document = cm.state.doc;
    const line = document.lineAt(cm.posAtDOM(lineElement, 0));
    const match = TASK_LINE.exec(line.text);
    if (!match || lineElement.querySelector('.task-list-item-checkbox') !== checkbox) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    const tasks = this.app.plugins.getPlugin('obsidian-tasks-plugin');
    const saved = await tasks?.loadData().catch(() => null);
    const settings = saved?.statusSettings;
    const statuses = new Map([[' ', 'Todo'], ['x', 'Done']]);
    for (const status of [...(settings?.coreStatuses ?? []), ...(settings?.customStatuses ?? [])]) {
      if (typeof status.name === 'string' && typeof status.symbol === 'string' && /^[^\]\r\n]$/u.test(status.symbol)) {
        statuses.set(status.symbol, status.name);
      }
    }
    if (cm.state.doc !== document || !checkbox.isConnected) return;

    const menu = new Menu();
    const current = match[2] === 'X' ? 'x' : match[2];
    const from = line.from + match[1].length;
    for (const [symbol, name] of statuses) {
      menu.addItem(item => item.setTitle(`${name} [${symbol}]`).setChecked(current === symbol).onClick(() => {
        if (symbol === current) return;
        if (cm.state.doc !== document || !cm.dom.isConnected) {
          new Notice('The task changed. Right-click its checkbox again.');
          return;
        }
        cm.dispatch({changes: {from, to: from + match[2].length, insert: symbol}, userEvent: 'input'});
      }));
    }
    menu.showAtMouseEvent(event);
  }
  async openTasksTab() {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(TASKS_VIEW).find(item => item.getRoot() === workspace.rootSplit);
    if (!leaf) {
      leaf = workspace.getLeaf('tab');
      await leaf.setViewState({type: TASKS_VIEW, active: true});
    }
    await workspace.revealLeaf(leaf);
  }
  saveSettings() {
    const snapshot = JSON.parse(JSON.stringify({
      ...this.settings, hideTaskIds: this.hideTaskIds,
      sidebarViews: this.sidebarViews, excludedFolders: this.excludedFolders
    }));
    const write = (this.settingsWrite ?? Promise.resolve()).catch(() => {}).then(() => this.saveData(snapshot));
    this.settingsWrite = write;
    return write.catch(error => {
      console.error('Tasks Companion settings', error);
      new Notice('Tasks Companion could not save its settings.');
    });
  }
  sidebarChanged() {
    for (const leaf of this.app.workspace.getLeavesOfType(TASKS_VIEW)) leaf.view.refresh();
    return this.saveSettings();
  }
  decorate(root) {
    // Dataview and Tasks own their rendered task DOM even inside CodeMirror.
    // All other editor content remains owned by our editor extension.
    const editorContent = el => el.closest('.cm-editor') && !el.closest('.dataview.task-list-item, .plugin-tasks-list-item');
    if (root.closest?.('.tvm-date-pill')) return;
    const targets = new Set(root.querySelectorAll?.('.task-list-item, .tasks-list-text') || []);
    const parent = root.closest?.('.task-list-item, .tasks-list-text'); if (parent) targets.add(parent);
    for (const target of targets) {
      if (editorContent(target)) continue;
      const doc = target.ownerDocument, walker = doc.createTreeWalker(target, 4);
      const texts = []; let node;
      while ((node = walker.nextNode())) {
        if (!editorContent(node.parentElement) && !node.parentElement.closest('.tvm-date-pill, .tvm-task-id, .task-id, code, pre, a, button, textarea, input')) texts.push(node);
      }
      for (const text of texts) {
        const matches = [...text.data.matchAll(datePattern())].filter(m => formatDate(m[2]));
        if (this.hideTaskIds) {
          matches.push(...text.data.matchAll(idPattern()));
          matches.sort((a, b) => a.index - b.index);
        }
        if (!matches.length) continue;
        const fragment = doc.createDocumentFragment(); let cursor = 0;
        for (const match of matches) {
          fragment.append(doc.createTextNode(text.data.slice(cursor, match.index)));
          if (match[1]) {
            const el = pill(doc, match[1], match[2]); el.dataset.tvmOriginal = match[0];
            fragment.append(el); this.rendered.add(el);
          } else {
            const el = doc.createElement('span');
            el.className = 'tvm-task-id'; el.hidden = true; el.textContent = match[0];
            fragment.append(el); this.hiddenIds.add(el);
          }
          cursor = match.index + match[0].length;
        }
        fragment.append(doc.createTextNode(text.data.slice(cursor))); text.replaceWith(fragment);
      }
    }
  }
  restoreIds() {
    for (const el of this.hiddenIds) {
      if (el.parentNode) el.replaceWith(el.ownerDocument.createTextNode(el.textContent));
    }
    this.hiddenIds.clear();
  }
  async setHideTaskIds(value) {
    this.hideTaskIds = value;
    const root = this.app.workspace.containerEl;
    root.classList.toggle('tvm-hide-task-ids', value);
    if (value) this.decorate(root);
    else this.restoreIds();
    for (const view of editorViews) view.dispatch({});
    await this.saveSettings();
  }
  onunload() {
    this.observer?.disconnect(); if (this.frame !== null) cancelAnimationFrame(this.frame);
    for (const el of this.rendered || []) if (el.isConnected) el.replaceWith(el.ownerDocument.createTextNode(el.dataset.tvmOriginal));
    this.app.workspace.containerEl.classList.remove('tvm-hide-task-ids');
    this.restoreIds();
    this.pendingRoots?.clear(); this.rendered = null;
  }
};

class TasksCompanionSettings extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    this.containerEl.empty();
    new Setting(this.containerEl)
      .setName('Hide task IDs')
      .setDesc('Hide inline task IDs in Live Preview, Reading view and task query results.')
      .addToggle(toggle => toggle
        .setValue(this.plugin.hideTaskIds)
        .onChange(value => this.plugin.setHideTaskIds(value)));
    this.displaySidebarSettings();
  }
  displaySidebarSettings() {
    const plugin = this.plugin;
    const container = this.containerEl;
    new Setting(container).setName('Tasks tab').setHeading();
    new Setting(container).setName('Excluded folders')
      .setDesc('One vault-relative folder path per line. Subfolders are also excluded.')
      .addTextArea(input => input.setPlaceholder('Archive').setValue(plugin.excludedFolders.join('\n'))
        .onChange(value => {
          plugin.excludedFolders = [...new Set(value.split('\n').map(folderPath).filter(Boolean))];
          return plugin.sidebarChanged();
        }));
    const folders = container.createEl('datalist', {attr: {id: 'tasks-companion-folders'}});
    for (const folder of this.app.vault.getAllLoadedFiles()) {
      if (Array.isArray(folder.children) && folder.path !== '/') folders.createEl('option', {value: folder.path});
    }
    const update = () => plugin.sidebarChanged();
    const redraw = () => { update(); this.display(); };
    for (const [index, view] of plugin.sidebarViews.entries()) {
      const builtin = DEFAULT_TASK_VIEWS.find(item => item.id === view.id);
      const row = new Setting(container).setName(builtin?.label ?? (view.kind === 'folder' ? 'Folder view' : 'Checkbox view'));
      if (!builtin) {
        row.addText(input => input.setPlaceholder('View name').setValue(view.label).onChange(value => {
          view.label = value;
          return update();
        }));
        row.addText(input => {
          input.setPlaceholder(view.kind === 'folder' ? 'Folder path' : 'Symbol or [symbol]')
            .setValue(view.kind === 'folder' ? view.value : `[${view.value}]`);
          input.inputEl.setAttribute('aria-label', view.kind === 'folder' ? 'Folder path' : 'Checkbox symbol');
          if (view.kind === 'folder') input.inputEl.setAttribute('list', folders.id);
          input.inputEl.addEventListener('change', () => {
            const text = input.getValue();
            const value = view.kind === 'folder' ? folderPath(text)
              : (text.match(/^\[([^\]])\]$/u)?.[1] ?? text);
            if (view.kind === 'checkbox' && !/^[^\]\r\n]$/u.test(value)) {
              input.setValue(`[${view.value}]`);
              new Notice('Enter one checkbox symbol, such as [R] or [ ].');
              return;
            }
            view.value = value;
            update();
          });
        });
      }
      row.addToggle(toggle => {
        toggle.setTooltip('Show in Tasks tab').setValue(view.enabled !== false)
          .onChange(value => { view.enabled = value; return update(); });
      });
      for (const [offset, icon, tip] of [[-1, 'arrow-up', 'Move up'], [1, 'arrow-down', 'Move down']]) {
        row.addExtraButton(button => {
          const next = index + offset;
          button.setIcon(icon).setTooltip(tip).setDisabled(next < 0 || next >= plugin.sidebarViews.length)
            .onClick(() => {
              plugin.sidebarViews.splice(index, 1);
              plugin.sidebarViews.splice(next, 0, view);
              redraw();
            });
        });
      }
      if (!builtin) row.addExtraButton(button => button.setIcon('trash-2').setTooltip('Remove view')
        .onClick(() => { plugin.sidebarViews.splice(index, 1); redraw(); }));
    }
    new Setting(container)
      .addButton(button => button.setButtonText('Add folder view').onClick(() => addView('folder')))
      .addButton(button => button.setButtonText('Add checkbox view').onClick(() => addView('checkbox')));
    function addView(kind) {
      plugin.sidebarViews.push({
        id: `custom-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        kind, label: '', value: kind === 'folder' ? '' : ' '
      });
      redraw();
    }
  }
}

const TASKS_VIEW = 'tasks-companion-sidebar';
const DEFAULT_TASK_VIEWS = [
  {id: 'today', label: 'Today', icon: 'calendar'},
  {id: 'upcoming', label: 'Upcoming', icon: 'calendar-days'},
  {id: 'all', label: 'Open', icon: 'list-todo'},
  {id: 'in-progress', label: 'In Progress', icon: 'circle-dashed'},
  {id: 'questions', label: 'Questions', icon: 'circle-help'},
  {id: 'done', label: 'Done', icon: 'circle-check'},
  {id: 'note', label: 'This Note', icon: 'file-text'}
];
const PAGE_SIZE = 60;
const TASK_SORTS = [
  ['default', 'Default for this view'],
  ['date', 'Date'],
  ['name', 'Task name'],
  ['note', 'Source note'],
  ['priority', 'Priority']
];
const TASK_PRIORITIES = ['🔺', '⏫', '🔼', '🔽', '⏬'];

function compareSidebarTasks(a, b, sort) {
  let order = 0;
  if (sort === 'date') order = (a.date ?? '9999').localeCompare(b.date ?? '9999');
  if (sort === 'name') order = a.text.localeCompare(b.text, undefined, {sensitivity: 'base', numeric: true});
  if (sort === 'note') order = a.file.basename.localeCompare(b.file.basename, undefined, {sensitivity: 'base', numeric: true});
  if (sort === 'priority') order = a.priority - b.priority;
  return order || a.file.path.localeCompare(b.file.path) || a.line - b.line;
}

function matchesTaskSearch(task, terms) {
  const text = `${task.text} ${task.file.path}`.toLocaleLowerCase();
  return terms.every(term => text.includes(term));
}
const TASK_LINE = /^(\s*(?:>[ \t]*)*(?:[-*+]|\d+[.)])[ \t]+\[)([^\]])(\](?:[ \t]+|$))(.*)$/u;

function folderPath(value) {
  return value.trim().replace(/^\/+|\/+$/g, '');
}

function inFolder(path, folder) {
  return Boolean(folder) && path.startsWith(folder + '/');
}

function sidebarTask(file, line, source) {
  const match = TASK_LINE.exec(source);
  if (!match) return null;
  const dates = new Map();
  for (const date of match[4].matchAll(datePattern())) {
    if (formatDate(date[2])) dates.set(date[1], date[2]);
  }
  const priority = TASK_PRIORITIES.findIndex(marker => match[4].includes(marker));
  return {
    file, line, source, status: match[2], text: match[4],
    date: dates.get('📅') ?? dates.get('⏳') ?? dates.get('🛫'),
    priority: priority < 0 ? 3 : priority + Number(priority >= 3),
    done: /^[xX-]$/.test(match[2])
  };
}

function matchesView(task, view, day, notePath) {
  switch (view.kind ?? view.id) {
    case 'folder': return inFolder(task.file.path, folderPath(view.value));
    case 'checkbox': return task.status === view.value || (view.value === 'x' && task.status === 'X');
    case 'today': return !task.done && (task.date ? task.date <= day : task.file.path === notePath);
    case 'upcoming': return !task.done && Boolean(task.date && task.date > day);
    case 'all': return !task.done;
    case 'in-progress': return task.status === '/';
    case 'questions': return task.status === '?';
    case 'done': return task.done;
    case 'note': return task.file.path === notePath;
    default: return false;
  }
}

function viewLabel(view) {
  const builtin = DEFAULT_TASK_VIEWS.find(item => item.id === view.id);
  return builtin?.label ?? (view.label.trim() || (view.kind === 'folder' ? view.value || 'Folder view' : `[${view.value}]`));
}

class TasksSidebar extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    this.fileTasks = new Map();
    this.viewId = 'today';
    this.limit = PAGE_SIZE;
    this.generation = 0;
    this.popup = null;
    this.searchQuery = '';
    this.sort = 'default';
  }
  getViewType() { return TASKS_VIEW; }
  getDisplayText() { return 'Tasks'; }
  getIcon() { return 'list-checks'; }
  async onOpen() {
    this.contentEl.addClass('tvm-sidebar');
    this.note = this.app.workspace.getActiveFile();
    const invalidate = file => {
      if (file?.extension !== 'md') return;
      this.fileTasks.delete(file);
      this.refresh();
    };
    this.registerEvent(this.app.metadataCache.on('changed', invalidate));
    this.registerEvent(this.app.metadataCache.on('resolved', () => this.refresh()));
    for (const event of ['rename', 'delete']) this.registerEvent(this.app.vault.on(event, invalidate));
    this.registerEvent(this.app.workspace.on('file-open', file => {
      if (file) this.note = file;
      this.refresh();
    }));
    this.refresh();
  }
  async onClose() {
    clearTimeout(this.refreshTimer);
    this.generation++;
    if (this.markdown) this.removeChild(this.markdown);
    this.fileTasks.clear();
  }
  refresh() {
    const generation = ++this.generation;
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.render(generation).catch(error => {
        console.error('Tasks Companion sidebar', error);
        if (generation === this.generation) this.results?.setText('Tasks could not be loaded.');
      });
    }, 80);
  }
  async tasksFor(file) {
    const cache = this.app.metadataCache.getFileCache(file);
    const positions = cache?.listItems?.filter(item => typeof item.task === 'string') ?? [];
    if (!positions.length) return [];
    if (this.fileTasks.get(file)?.cache === cache) return this.fileTasks.get(file).tasks;
    let source;
    try {
      source = await this.app.vault.cachedRead(file);
    } catch (error) {
      if (this.app.vault.getAbstractFileByPath(file.path) !== file) return [];
      throw error;
    }
    const lines = source.split(/\r?\n/);
    const tasks = positions.map(item => {
      const line = item.position.start.line;
      return sidebarTask(file, line, lines[line] ?? '');
    }).filter(Boolean);
    if (this.app.metadataCache.getFileCache(file) === cache) this.fileTasks.set(file, {cache, tasks});
    return tasks;
  }
  async render(generation) {
    const views = this.plugin.sidebarViews.filter(view => view.enabled !== false);
    const view = views.find(item => item.id === this.viewId) ?? views[0];
    this.viewId = view?.id;
    const day = localDay();
    const notePath = this.note?.path;
    const terms = this.searchQuery.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const tasks = [];
    if (view) {
      const files = this.app.vault.getMarkdownFiles().filter(file =>
        !this.plugin.excludedFolders.some(folder => inFolder(file.path, folder)) &&
        (view.kind !== 'folder' || inFolder(file.path, folderPath(view.value))) &&
        (view.id !== 'note' || file.path === notePath));
      for (let index = 0; index < files.length; index += 32) {
        if (generation !== this.generation) return;
        const batch = await Promise.all(files.slice(index, index + 32).map(file => this.tasksFor(file)));
        for (const entries of batch) {
          for (const task of entries) if (matchesView(task, view, day, notePath) && matchesTaskSearch(task, terms)) tasks.push(task);
        }
      }
      const sort = this.sort === 'default' && ['today', 'upcoming'].includes(view.id) ? 'date' : this.sort;
      tasks.sort((a, b) => compareSidebarTasks(a, b, sort));
    }
    if (generation !== this.generation) return;
    const previousNav = this.contentEl.querySelector('.tvm-sidebar-views');
    const navScroll = previousNav?.scrollTop ?? 0;
    const active = this.contentEl.ownerDocument.activeElement;
    const focusedView = previousNav?.contains(active);
    const focusedSearch = active === this.searchInput;
    const selection = focusedSearch ? [active.selectionStart, active.selectionEnd] : null;
    const focusedControl = this.contentEl.contains(active) ? active?.dataset.tvmControl : null;
    const taskScroll = this.taskPane?.scrollTop ?? 0;
    if (this.markdown) this.removeChild(this.markdown);
    this.markdown = this.addChild(new Component());
    const markdown = this.markdown;
    this.contentEl.empty();
    const layout = this.contentEl.createDiv({cls: 'tvm-sidebar-layout'});
    const nav = layout.createEl('nav', {cls: 'tvm-sidebar-views', attr: {'aria-label': 'Task views'}});
    let selectedButton;
    for (const [index, item] of views.entries()) {
      const button = nav.createEl('button', {attr: {type: 'button', 'aria-pressed': String(item === view)}});
      setIcon(button.createSpan({cls: 'tvm-sidebar-icon'}), item.icon ?? (item.kind === 'folder' ? 'folder' : 'square-check'));
      button.createSpan({cls: 'tvm-sidebar-view-label', text: viewLabel(item)});
      if (item === view) selectedButton = button;
      button.onclick = () => {
        const wasPopup = this.popup === 'views';
        if (wasPopup) {
          this.setPopup(null);
          this.controls.views.focus({preventScroll: true});
        }
        if (this.viewId === item.id) return;
        this.viewId = item.id;
        this.limit = PAGE_SIZE;
        this.taskPane.scrollTop = 0;
        this.refresh();
      };
      if (item.id === 'all' || item.id === 'done' || views[index + 1]?.id === 'done') {
        nav.createEl('hr', {cls: 'tvm-sidebar-divider', attr: {'aria-hidden': 'true'}});
      }
    }
    nav.scrollTop = navScroll;
    const pane = layout.createEl('section', {cls: 'tvm-sidebar-pane', attr: {'aria-label': 'Task list'}});
    this.taskPane = pane;
    this.renderControls(layout, nav, selectedButton);
    if (focusedSearch && this.popup === 'search') {
      this.searchInput.focus({preventScroll: true});
      this.searchInput.setSelectionRange(...selection);
    } else if (focusedControl) {
      this.controls[focusedControl]?.focus({preventScroll: true});
    } else if (focusedView) {
      selectedButton?.focus({preventScroll: true});
    }
    const header = pane.createDiv({cls: 'tvm-sidebar-header'});
    header.createEl('h3', {text: view ? viewLabel(view) : 'Tasks'});
    if (view) header.createSpan({text: String(tasks.length), attr: {'aria-label': `${tasks.length} tasks`}});
    this.results = pane.createDiv({cls: 'tvm-sidebar-results markdown-rendered markdown-preview-view'});
    if (!tasks.length) {
      this.results.createDiv({cls: 'tvm-sidebar-empty', text: !view ? 'Enable a view in Tasks Companion settings.'
        : terms.length ? 'No matching tasks.' : 'No tasks in this view.'});
    }
    const results = this.results;
    for (const task of tasks.slice(0, this.limit)) {
      if (generation !== this.generation) return;
      await this.renderTask(results, task, markdown);
    }
    if (generation !== this.generation) return;
    if (tasks.length > this.limit) {
      const more = pane.createEl('button', {text: 'Show more tasks'});
      more.onclick = () => { this.limit += PAGE_SIZE; this.refresh(); };
    }
    pane.scrollTop = taskScroll;
  }
  setPopup(name) {
    this.popup = name;
    for (const [key, button] of Object.entries(this.controls)) {
      button.setAttribute('aria-expanded', String(key === name));
    }
    this.navigation.classList.toggle('tvm-sidebar-popup-open', name === 'views');
    this.searchPanel.hidden = name !== 'search';
    this.sortPanel.hidden = name !== 'sort';
  }
  renderControls(layout, nav, selectedView) {
    this.navigation = nav;
    const toolbar = layout.createDiv({cls: 'tvm-sidebar-actions'});
    this.controls = {};
    const actions = [
      ['views', 'panel-left', 'Task views'],
      ['search', 'search', 'Search tasks'],
      ['sort', 'sliders-horizontal', 'Sort tasks']
    ];
    this.searchPanel = layout.createDiv({cls: 'tvm-sidebar-popover tvm-sidebar-search'});
    this.searchInput = this.searchPanel.createEl('input', {
      attr: {type: 'text', placeholder: 'Search this view…', 'aria-label': 'Search this view'}
    });
    this.searchInput.value = this.searchQuery;
    const updateSearch = value => {
      this.searchQuery = value;
      this.limit = PAGE_SIZE;
      this.taskPane.scrollTop = 0;
      this.refresh();
    };
    this.searchInput.oninput = () => updateSearch(this.searchInput.value);
    const clear = this.searchPanel.createEl('button', {
      attr: {type: 'button', title: 'Clear search', 'aria-label': 'Clear search'}
    });
    setIcon(clear, 'x');
    clear.onclick = () => {
      this.searchInput.value = '';
      this.searchInput.focus();
      updateSearch('');
    };
    this.sortPanel = layout.createDiv({cls: 'tvm-sidebar-popover tvm-sidebar-sort'});
    let selectedSort;
    for (const [value, label] of TASK_SORTS) {
      const option = this.sortPanel.createEl('button', {
        text: label, attr: {type: 'button', 'aria-pressed': String(this.sort === value)}
      });
      if (this.sort === value) selectedSort = option;
      option.onclick = () => {
        this.sort = value;
        this.limit = PAGE_SIZE;
        this.taskPane.scrollTop = 0;
        this.setPopup(null);
        this.controls.sort.focus({preventScroll: true});
        this.refresh();
      };
    }
    for (const [name, icon, label] of actions) {
      const button = toolbar.createEl('button', {
        cls: `tvm-sidebar-action tvm-sidebar-action-${name}`,
        attr: {type: 'button', title: label, 'aria-label': label}
      });
      button.dataset.tvmControl = name;
      setIcon(button, icon);
      this.controls[name] = button;
      button.onclick = () => {
        const next = this.popup === name ? null : name;
        this.setPopup(next);
        if (next === 'views') (selectedView ?? nav.querySelector('button'))?.focus();
        if (next === 'search') this.searchInput.focus();
        if (next === 'sort') selectedSort?.focus();
      };
    }
    this.controls.search.classList.toggle('tvm-sidebar-action-active', Boolean(this.searchQuery.trim()));
    this.controls.sort.classList.toggle('tvm-sidebar-action-active', this.sort !== 'default');
    this.setPopup(this.popup);
    layout.addEventListener('click', event => {
      if (!this.popup || toolbar.contains(event.target)) return;
      const panel = {views: nav, search: this.searchPanel, sort: this.sortPanel}[this.popup];
      if (!panel.contains(event.target)) this.setPopup(null);
    });
    layout.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !this.popup) return;
      event.preventDefault();
      event.stopPropagation();
      const button = this.controls[this.popup];
      this.setPopup(null);
      button.focus({preventScroll: true});
    });
  }
  async renderTask(results, task, component) {
    const row = results.createDiv({cls: 'tvm-sidebar-task'});
    const list = row.createEl('ul', {cls: 'contains-task-list'});
    const item = list.createEl('li', {cls: 'task-list-item', attr: {'data-task': task.status}});
    const checkbox = item.createEl('input', {
      cls: 'task-list-item-checkbox',
      attr: {type: 'checkbox', 'data-task': task.status, 'aria-label': task.done ? 'Reopen task' : 'Change task status'}
    });
    const checked = task.status !== ' ';
    checkbox.checked = checked;
    item.toggleClass('is-checked', checked);
    checkbox.onclick = async event => {
      event.preventDefault();
      event.stopPropagation();
      checkbox.disabled = true;
      try {
        await this.toggleTask(task);
      } catch (error) {
        console.error('Tasks Companion task update', error);
        new Notice('The task could not be updated.');
      } finally {
        checkbox.disabled = false;
      }
    };
    const label = item.createDiv({cls: 'tvm-sidebar-task-text'});
    await MarkdownRenderer.render(this.app, task.text, label, task.file.path, component);
    const lastBlock = label.lastElementChild;
    const inlineContent = lastBlock?.matches('p') ? lastBlock : label;
    inlineContent.append(' ');
    const source = inlineContent.createEl('button', {cls: 'tvm-sidebar-source', attr: {type: 'button', title: task.file.path}});
    setIcon(source.createSpan({cls: 'tvm-sidebar-icon'}), 'file-text');
    source.createSpan({text: task.file.basename});
    source.onclick = () => this.openTask(task).catch(error => {
      console.error('Tasks Companion task navigation', error);
      new Notice('The source note could not be opened.');
    });
    this.plugin.decorate(item);
  }
  async openTask(task) {
    const line = task.line;
    const leaf = this.app.workspace.getLeaf(false);
    await leaf.openFile(task.file, {
      active: true, eState: {line, cursor: {from: {line, ch: 0}, to: {line, ch: 0}}}
    });
  }
  async toggleTask(task) {
    const api = this.app.plugins.getPlugin('obsidian-tasks-plugin')?.apiV1;
    const replacement = source => {
      if (source !== task.source) throw new Error('The source task has moved or changed');
      if (api) return api.executeToggleTaskDoneCommand(source, task.file.path);
      return source.replace(TASK_LINE, (_, prefix, status, suffix, text) =>
        prefix + (status === ' ' ? 'x' : ' ') + suffix + text);
    };
    const editor = this.app.workspace.getLeavesOfType('markdown')
      .map(leaf => leaf.view).find(view => view.file === task.file && view.getMode() === 'source')?.editor;
    if (editor) {
      const original = editor.getLine(task.line);
      const updated = replacement(original);
      if (updated !== original) editor.replaceRange(updated,
        {line: task.line, ch: 0}, {line: task.line, ch: original.length});
    } else {
      await this.app.vault.process(task.file, content => {
        const lines = content.split(/(\r?\n)/);
        const index = task.line * 2;
        lines[index] = replacement(lines[index]).replace(/\r?\n/g, lines[index + 1] ?? '\n');
        return lines.join('');
      });
    }
  }
}
