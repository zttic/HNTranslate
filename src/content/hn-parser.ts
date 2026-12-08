export type HNItemKind = 'title' | 'toptext' | 'comment';

export interface HNTranslatableItem {
  id: string;
  kind: HNItemKind;
  /** The primary element to observe for viewport visibility and render into */
  element: HTMLElement;
  /** For titles: the `.titleline` parent container */
  titlelineEl?: HTMLElement;
  /** For comments: the `.comhead` header where the inline [译] toggle is mounted */
  comheadEl?: HTMLElement;
  /** For comments: the `<tr class="athing comtr">` row */
  rowEl?: HTMLElement;
}

export function isItemPage(loc: Location = window.location): boolean {
  return loc.pathname === '/item';
}

export function collectTranslatableItems(doc: Document = document): HNTranslatableItem[] {
  const items: HNTranslatableItem[] = [];
  let fallbackIndex = 0;

  // 1. Story titles (both list pages and item page header)
  const titleAnchors = doc.querySelectorAll<HTMLAnchorElement>('tr.athing .titleline > a');
  titleAnchors.forEach((anchor) => {
    const text = (anchor.textContent ?? '').trim();
    if (!text) return;
    const row = anchor.closest('tr.athing');
    const id = row?.id ? `title-${row.id}` : `title-idx-${fallbackIndex++}`;
    const titlelineEl = anchor.closest<HTMLElement>('.titleline') ?? undefined;
    items.push({
      id,
      kind: 'title',
      element: anchor,
      titlelineEl,
      rowEl: (row as HTMLElement | null) ?? undefined,
    });
  });

  // 2. Story top text (Ask HN / Show HN / Jobs description on item page)
  const toptextEl = doc.querySelector<HTMLElement>('.fatitem .toptext');
  if (toptextEl && (toptextEl.textContent ?? '').trim()) {
    items.push({
      id: 'toptext-main',
      kind: 'toptext',
      element: toptextEl,
    });
  }

  // 3. Comments on item page
  const commentRows = doc.querySelectorAll<HTMLElement>('tr.athing.comtr');
  commentRows.forEach((row) => {
    const commtext = row.querySelector<HTMLElement>('.commtext');
    if (!commtext) return;
    const text = (commtext.textContent ?? '').trim();
    if (!text) return;

    const comhead = row.querySelector<HTMLElement>('.comhead') ?? undefined;
    const id = row.id ? `comment-${row.id}` : `comment-idx-${fallbackIndex++}`;
    items.push({
      id,
      kind: 'comment',
      element: commtext,
      comheadEl: comhead,
      rowEl: row,
    });
  });

  return items;
}

export function isItemCollapsed(item: HNTranslatableItem): boolean {
  if (item.kind !== 'comment') return false;
  if (item.rowEl?.classList.contains('coll')) return true;
  if (item.element.closest('.noshow')) return true;
  return false;
}
