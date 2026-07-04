const SELECTED_KEY = 'anr.selected.v1';
const PUBLISHED_KEY = 'anr.published.v1';

const labels = {
  cybersecurity: {
    eyebrow: 'Cybersecurity / AI Security / Breach News',
    title: 'Daily Cybersecurity News',
    rtfHeading: 'Cybersecurity, AI Security, and Breach News'
  },
  hipaa: {
    eyebrow: 'HIPAA / Healthcare Breach News',
    title: 'Daily HIPAA Data Breach News',
    rtfHeading: 'HIPAA and Healthcare Data Breach News'
  },
  cve: {
    eyebrow: 'CVE / CISA / KEV Intelligence',
    title: 'Daily CVE Information',
    rtfHeading: 'CVE, CISA, and KEV Intelligence'
  }
};
const categoryOrder = Object.keys(labels);

const state = {
  category: categoryOrder.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'cybersecurity',
  view: 'current',
  stories: [],
  busy: false
};

const storyList = document.querySelector('#storyList');
const template = document.querySelector('#storyTemplate');
const refreshButton = document.querySelector('#refreshButton');
const publishButton = document.querySelector('#publishButton');
const latestButton = document.querySelector('#latestButton');
const statusText = document.querySelector('#statusText');
const countText = document.querySelector('#countText');

function readStore(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

const getSelected = () => readStore(SELECTED_KEY, {});
const getPublished = () => readStore(PUBLISHED_KEY, []);

function publishedKeys() {
  const keys = new Set();
  for (const batch of getPublished()) {
    for (const story of batch.stories) keys.add(story.story_key);
  }
  return keys;
}

async function api(path) {
  const response = await fetch(path);
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.ok === false) throw new Error(body.error || response.statusText);
  return body;
}

function setBusy(busy, message = '') {
  state.busy = busy;
  refreshButton.disabled = busy;
  publishButton.disabled = busy;
  if (message) statusText.textContent = message;
}

function renderStories(stories) {
  storyList.replaceChildren();
  countText.textContent = `${stories.length} ${stories.length === 1 ? 'story' : 'stories'}`;
  if (!stories.length) {
    const empty = document.createElement('div');
    empty.className = 'empty';
    empty.textContent = {
      history: 'No published stories yet.',
      selected: 'No stories selected. Use "Add to RTF" on the Current view.',
      current: 'No current stories. Refresh to collect the latest items.'
    }[state.view];
    storyList.append(empty);
    return;
  }

  const selected = getSelected();
  for (const story of stories) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.querySelector('.severity').textContent = story.severity;
    node.querySelector('.severity').classList.add(story.severity);
    node.querySelector('.source').textContent = story.source;
    node.querySelector('h2').textContent = story.title;
    node.querySelector('.summary').textContent = story.summary;
    node.querySelector('.source-link').href = story.url;

    const publishedDate = node.querySelector('.published-date');
    if (state.view === 'history' && story.publishedAt) {
      publishedDate.textContent = `Published ${story.publishedAt.slice(0, 10)}`;
    } else {
      publishedDate.remove();
    }

    const software = node.querySelector('.software');
    if (story.matched_software) {
      software.textContent = `Tracked software: ${story.matched_software}`;
    } else {
      software.remove();
    }

    const toggle = node.querySelector('.toggle');
    if (state.view === 'history') {
      toggle.textContent = 'Published';
      toggle.disabled = true;
    } else {
      const isSelected = Boolean(selected[story.story_key]);
      toggle.textContent = isSelected ? 'Selected' : 'Add to RTF';
      toggle.classList.toggle('selected', isSelected);
      toggle.addEventListener('click', () => {
        const current = getSelected();
        if (current[story.story_key]) {
          delete current[story.story_key];
        } else {
          current[story.story_key] = story;
        }
        writeStore(SELECTED_KEY, current);
        statusText.textContent = `${Object.keys(current).length} selected for the next RTF.`;
        render();
      });
    }

    storyList.append(node);
  }
}

function render() {
  if (state.view === 'selected') {
    renderStories(Object.values(getSelected()).filter((story) => story.category === state.category));
    return;
  }
  if (state.view === 'history') {
    const published = [];
    for (const batch of getPublished()) {
      for (const story of batch.stories) {
        if (story.category === state.category) published.push({ ...story, publishedAt: batch.publishedAt });
      }
    }
    renderStories(published.reverse());
    return;
  }
  const hidden = publishedKeys();
  renderStories(state.stories.filter((story) => !hidden.has(story.story_key)));
}

async function loadStories(fresh = false) {
  setBusy(true, fresh ? 'Refreshing sources...' : 'Loading stories...');
  try {
    const suffix = fresh ? `&fresh=${Date.now()}` : '';
    const data = await api(`/api/stories?category=${encodeURIComponent(state.category)}${suffix}`);
    state.stories = data.stories;
    const errorNote = data.errors.length ? ` (${data.errors.length} source errors)` : '';
    statusText.textContent = `Loaded ${data.stories.length} stories${errorNote}. Fetched ${new Date(data.fetchedAt).toLocaleTimeString()}.`;
    render();
  } catch (error) {
    statusText.textContent = error.message;
  } finally {
    setBusy(false);
  }
}

function rtfEscape(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/{/g, '\\{')
    .replace(/}/g, '\\}')
    .replace(/[^\x20-\x7e]/g, (ch) => `\\u${ch.codePointAt(0)}?`)
    .replace(/\n/g, '\\line ');
}

async function logoRtf() {
  try {
    const response = await fetch('/logo.png');
    if (!response.ok) throw new Error('no logo');
    const bytes = new Uint8Array(await response.arrayBuffer());
    let hex = '';
    for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
    return `{\\pict\\pngblip\\picwgoal1100\\pichgoal1070 ${hex}}\\line\\line\n`;
  } catch {
    return '\\fs30\\b Awesome News Reader\\b0\\fs20\\line\\line\n';
  }
}

async function generateRtf(stories, date) {
  let body = '{\\rtf1\\ansi\\deff0{\\fonttbl{\\f0 Arial;}}\\margl720\\margr720\\margt540\\margb540\\f0\\fs20\n';
  body += await logoRtf();
  body += `\\b Daily Security Update - ${rtfEscape(date)}\\b0\\line\\line\n`;
  body += '\\fs18 Selected items for IT executives, IT, and cybersecurity teams.\\line\\line\n';
  for (const category of categoryOrder) {
    const items = stories.filter((story) => story.category === category);
    if (!items.length) continue;
    body += `\\fs22\\b ${rtfEscape(labels[category].rtfHeading)}\\b0\\fs20\\line\n`;
    for (const story of items) {
      body += `\\b [${rtfEscape(story.severity.toUpperCase())}] ${rtfEscape(story.title)}\\b0\\line\n`;
      body += `${rtfEscape(story.summary)}\\line\n`;
      body += `Source: ${rtfEscape(story.source)} - ${rtfEscape(story.url)}\\line\\line\n`;
    }
  }
  body += '}';
  return body;
}

function downloadRtf(content, date) {
  const blob = new Blob([content], { type: 'application/rtf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `${date}-daily-security-update.rtf`;
  link.click();
  URL.revokeObjectURL(link.href);
}

function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

publishButton.addEventListener('click', async () => {
  const selected = Object.values(getSelected());
  if (!selected.length) {
    statusText.textContent = 'No selected stories to publish.';
    return;
  }
  setBusy(true, 'Generating RTF...');
  try {
    const date = localDate();
    downloadRtf(await generateRtf(selected, date), date);
    const published = getPublished();
    published.push({ publishedAt: new Date().toISOString(), stories: selected });
    writeStore(PUBLISHED_KEY, published);
    writeStore(SELECTED_KEY, {});
    statusText.textContent = `Generated RTF with ${selected.length} stories.`;
    render();
  } catch (error) {
    statusText.textContent = error.message;
  } finally {
    setBusy(false);
  }
});

latestButton.addEventListener('click', async () => {
  const published = getPublished();
  const latest = published[published.length - 1];
  if (!latest) {
    statusText.textContent = 'No RTF has been generated yet.';
    return;
  }
  const date = latest.publishedAt.slice(0, 10);
  downloadRtf(await generateRtf(latest.stories, date), date);
  statusText.textContent = `Re-downloaded RTF from ${date}.`;
});

refreshButton.addEventListener('click', () => loadStories(true));

document.querySelectorAll('.category-tab').forEach((tab) => {
  tab.addEventListener('click', async () => {
    document.querySelectorAll('.category-tab').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    state.category = tab.dataset.category;
    location.hash = state.category;
    applyLabels();
    await loadStories();
  });
});

document.querySelectorAll('[data-view]').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('[data-view]').forEach((item) => item.classList.remove('active'));
    tab.classList.add('active');
    state.view = tab.dataset.view;
    render();
  });
});

function applyLabels() {
  document.title = labels[state.category].title;
  document.querySelector('#categoryLabel').textContent = labels[state.category].eyebrow;
  document.querySelector('#pageTitle').textContent = labels[state.category].title;
}

document.querySelectorAll('.category-tab').forEach((tab) => {
  tab.classList.toggle('active', tab.dataset.category === state.category);
});
applyLabels();
loadStories();
