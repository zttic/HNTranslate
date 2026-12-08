export interface SerializedContent {
  /** Clean text with opaque placeholders ready to send to the LLM */
  text: string;
  /** Map of placeholder token -> cloned safe DOM element */
  placeholders: Map<string, HTMLElement>;
}

const URL_TEXT_PATTERN = /^https?:\/\/\S+$/i;
const PLACEHOLDER_REGEX = /\[\[(?:CODE|ICODE|URL|LINK)_\d+\]\]/g;

function cloneSafeAnchor(anchor: HTMLAnchorElement): HTMLAnchorElement {
  const clone = document.createElement('a');
  const href = anchor.getAttribute('href');
  if (href && /^(https?:\/\/|\/|#|mailto:)/i.test(href.trim())) {
    clone.setAttribute('href', href);
  }
  const rel = anchor.getAttribute('rel');
  if (rel) clone.setAttribute('rel', rel);
  const target = anchor.getAttribute('target');
  if (target) clone.setAttribute('target', target);
  clone.textContent = anchor.textContent ?? '';
  return clone;
}

/**
 * Extracts text from a Hacker News `.commtext` or `.toptext` container while protecting
 * `<pre><code>` blocks, inline `<code>`, and raw URL `<a>` tags as opaque placeholders.
 */
export function serializeRichElement(container: HTMLElement): SerializedContent {
  const placeholders = new Map<string, HTMLElement>();
  let codeIdx = 0;
  let icodeIdx = 0;
  let urlIdx = 0;
  let linkIdx = 0;

  function walkNode(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) {
      return node.textContent ?? '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return '';
    }

    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    // Skip HN's embedded reply button if ever nested
    if (el.classList.contains('reply')) {
      return '';
    }

    if (tag === 'pre') {
      const token = `[[CODE_${codeIdx++}]]`;
      placeholders.set(token, el.cloneNode(true) as HTMLElement);
      return `\n\n${token}\n\n`;
    }

    if (tag === 'code') {
      const token = `[[ICODE_${icodeIdx++}]]`;
      placeholders.set(token, el.cloneNode(true) as HTMLElement);
      return token;
    }

    if (tag === 'a') {
      const anchor = el as HTMLAnchorElement;
      const text = (anchor.textContent ?? '').trim();
      if (URL_TEXT_PATTERN.test(text) || text.endsWith('...')) {
        const token = `[[URL_${urlIdx++}]]`;
        placeholders.set(token, cloneSafeAnchor(anchor));
        return token;
      }
      const token = `[[LINK_${linkIdx++}]]`;
      placeholders.set(token, cloneSafeAnchor(anchor));
      return token;
    }

    if (tag === 'br') {
      return '\n';
    }

    const inner = Array.from(el.childNodes).map(walkNode).join('');

    if (tag === 'p') {
      return `\n\n${inner}\n\n`;
    }

    return inner;
  }

  const raw = Array.from(container.childNodes).map(walkNode).join('');
  // Normalize excessive blank lines while keeping paragraph boundaries
  const text = raw
    .replace(/\r\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { text, placeholders };
}

/**
 * Safely rebuilds DOM nodes from LLM-translated text + original placeholder map.
 * Never assigns raw LLM output to innerHTML, preventing any XSS injection.
 */
export function deserializeToFragment(
  translatedText: string,
  placeholders: Map<string, HTMLElement>,
  doc: Document = document,
): DocumentFragment {
  const fragment = doc.createDocumentFragment();
  const paragraphs = translatedText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of paragraphs) {
    // If paragraph is solely a block code placeholder, insert the <pre> directly
    if (/^\[\[CODE_\d+\]\]$/.test(para) && placeholders.has(para)) {
      fragment.appendChild(placeholders.get(para)!.cloneNode(true));
      continue;
    }

    const pEl = doc.createElement('p');
    let lastIndex = 0;
    PLACEHOLDER_REGEX.lastIndex = 0;

    let match: RegExpExecArray | null;
    while ((match = PLACEHOLDER_REGEX.exec(para)) !== null) {
      const before = para.slice(lastIndex, match.index);
      if (before) {
        appendTextWithBreaks(pEl, before, doc);
      }

      const token = match[0];
      const originalNode = placeholders.get(token);
      if (originalNode) {
        pEl.appendChild(originalNode.cloneNode(true));
      } else {
        pEl.appendChild(doc.createTextNode(token));
      }

      lastIndex = match.index + token.length;
    }

    const rest = para.slice(lastIndex);
    if (rest) {
      appendTextWithBreaks(pEl, rest, doc);
    }

    fragment.appendChild(pEl);
  }

  return fragment;
}

function appendTextWithBreaks(parent: HTMLElement, text: string, doc: Document): void {
  const lines = text.split('\n');
  lines.forEach((line, idx) => {
    if (idx > 0) {
      parent.appendChild(doc.createElement('br'));
    }
    if (line) {
      parent.appendChild(doc.createTextNode(line));
    }
  });
}
