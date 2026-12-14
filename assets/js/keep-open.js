// Redraws a part of the page keeping its open drop-downs (<details>) open: automatic refreshes (new data every few
// minutes, the account, the admin panel) must never close what the visitor opened. Each one is known by its title
// and its position among those with the same title.
export function keepOpen(root, draw) {
  const key = (details, all) => {
    const title = details.querySelector(':scope > summary')?.textContent.trim() || '';
    return `${title}#${all.filter(d => (d.querySelector(':scope > summary')?.textContent.trim() || '') === title).indexOf(details)}`;
  };
  const before = root ? [...root.querySelectorAll('details')] : [];
  const open = new Set(before.filter(d => d.open).map(d => key(d, before)));
  draw();
  if (!root || !open.size) return;
  const after = [...root.querySelectorAll('details')];
  for (const details of after) if (open.has(key(details, after))) details.open = true;
}
