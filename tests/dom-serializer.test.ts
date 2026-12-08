import { describe, expect, it } from 'vitest';
import { deserializeToFragment, serializeRichElement } from '../src/content/dom-serializer';

describe('dom-serializer', () => {
  it('protects code blocks, inline code, and URLs as placeholders and restores them safely', () => {
    const container = document.createElement('div');
    container.className = 'commtext c00';
    container.innerHTML =
      'First bare paragraph with <code>cargo build</code> and ' +
      '<a href="https://rust-lang.org" rel="nofollow">https://rust-lang.org</a>.' +
      '<p>Second paragraph with code:</p>' +
      '<pre><code>fn main() {\n  println!("hello");\n}</code></pre>' +
      '<p>Check <a href="https://example.com/docs">the docs</a>.</p>';

    const serialized = serializeRichElement(container);

    expect(serialized.text).toContain('[[ICODE_0]]');
    expect(serialized.text).toContain('[[URL_0]]');
    expect(serialized.text).toContain('[[CODE_0]]');
    expect(serialized.text).toContain('[[LINK_0]]');
    expect(serialized.text).not.toContain('println!("hello")');

    const fakeTranslation = [
      '第一段包含 [[ICODE_0]] 和 [[URL_0]]。',
      '第二段包含代码：',
      '[[CODE_0]]',
      '查看 [[LINK_0]]。',
    ].join('\n\n');

    const fragment = deserializeToFragment(fakeTranslation, serialized.placeholders, document);
    const out = document.createElement('div');
    out.appendChild(fragment);

    expect(out.querySelector('code')?.textContent).toBe('cargo build');
    expect(out.querySelector('pre code')?.textContent).toContain('println!("hello")');
    const links = out.querySelectorAll('a');
    expect(links.length).toBe(2);
    expect(links[0].getAttribute('href')).toBe('https://rust-lang.org');
    expect(links[1].getAttribute('href')).toBe('https://example.com/docs');
  });

  it('prevents XSS by escaping HTML tags returned by untrusted LLM output', () => {
    const placeholders = new Map<string, HTMLElement>();
    const malicious = 'Hello <img src=x onerror="alert(1)"><script>window.__xss=true</script>';

    const fragment = deserializeToFragment(malicious, placeholders, document);
    const out = document.createElement('div');
    out.appendChild(fragment);

    expect(out.querySelector('script')).toBeNull();
    expect(out.querySelector('img')).toBeNull();
    expect(out.textContent).toContain('<script>window.__xss=true</script>');
  });
});
