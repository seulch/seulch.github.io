const root = document.documentElement;
const theme = document.querySelector('.theme');

function setTheme(dark) {
  root.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  document.querySelector('meta[name="theme-color"]').content =
    getComputedStyle(root).getPropertyValue('--paper').trim();
}

setTheme(root.dataset.theme === 'dark');
theme.hidden = false;
theme.addEventListener('click', () => {
  setTheme(root.dataset.theme !== 'dark');
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
});

const layout = document.querySelector('.switch');
const projects = document.querySelector('.projects');
layout.hidden = false;
layout.addEventListener('click', (event) => {
  const selected = event.target.closest('button');
  if (!selected) return;
  projects.dataset.view = selected.dataset.layout;
  for (const button of layout.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', button === selected);
  }
});

const copy = document.getElementById('copy');
const copyStatus = document.getElementById('copy-status');
let feedbackTimer;
copy.hidden = !navigator.clipboard?.writeText;
copy.addEventListener('click', async () => {
  const email = document.querySelector('.mail a');
  try {
    await navigator.clipboard.writeText(email.textContent);
    copyStatus.textContent = 'Email copied';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(email);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    copyStatus.textContent = 'Select Copy to copy the address';
  }
  clearTimeout(feedbackTimer);
  feedbackTimer = setTimeout(() => { copyStatus.textContent = ''; }, 2200);
});

// Show how the two weight matrices depend on the hidden layer's width.
const units = document.getElementById('units');
const network = document.querySelector('.network-drawing');
function drawNetwork() {
  const count = Number(units.value);
  const layers = [2, count, 4].map((size, layer) =>
    Array.from({ length: size }, (_, i) => ({
      x: 56 + layer * 174,
      y: 82 + (i - (size - 1) / 2) * 140 / Math.max(2, size - 1)
    }))
  );

  const links = [];
  for (const layer of [0, 1]) {
    for (const a of layers[layer]) {
      for (const b of layers[layer + 1]) {
        links.push('M' + a.x + ' ' + a.y + 'L' + b.x + ' ' + b.y);
      }
    }
  }
  const nodes = layers.flat().map(({ x, y }) =>
    '<circle cx="' + x + '" cy="' + y + '" r="7.5" fill="' +
      (x === 230 ? '#ffff91' : '#81d972') + '"/>'
  );
  network.innerHTML = '<path d="' + links.join('') + '" stroke="#55816a" stroke-width=".95"/>' +
    '<g stroke="#153727" stroke-width="1.8">' + nodes.join('') + '</g>';
  document.querySelector('.network output').value = count;
  document.querySelector('.dimensions').textContent =
    'Weight matrices: 2 × ' + count + ' and ' + count + ' × 4 (' + 6 * count + ' weights)';
}
units.addEventListener('input', drawNetwork);
drawNetwork();
document.querySelector('.network').hidden = false;
if (customElements.get('ray-demo')) document.querySelector('#maze .example').hidden = false;

// Keep each project addressable by URL and readable as an inline section without JS.
const details = document.getElementById('details');
const dialog = document.querySelector('dialog');
const slot = dialog.querySelector('.project-slot');
const pages = new Map([...details.children].map(section => ['#' + section.id, section]));

function openProject() {
  const page = pages.get(location.hash);
  if (!page) {
    if (dialog.open) dialog.close();
    return;
  }
  if (slot.firstElementChild !== page) {
    if (slot.firstElementChild) details.append(slot.firstElementChild);
    slot.append(page);
  }
  dialog.setAttribute('aria-labelledby', page.getAttribute('aria-labelledby'));
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

if (typeof dialog.showModal === 'function') {
  details.hidden = true;
  for (const link of document.querySelectorAll('[data-project]')) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.addEventListener('click', (event) => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.pushState({ project: link.hash }, '', link.hash);
      openProject();
    });
  }
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    if (slot.firstElementChild) details.append(slot.firstElementChild);
    if (!pages.has(location.hash)) return;
    if (history.state?.project === location.hash) {
      history.back();
    } else {
      history.replaceState(null, '', '#work');
      document.getElementById('work').scrollIntoView({ behavior: 'instant' });
    }
  });
  window.addEventListener('hashchange', openProject);
  openProject();
}
