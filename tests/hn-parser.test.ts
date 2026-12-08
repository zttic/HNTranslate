import { describe, expect, it } from 'vitest';
import { collectTranslatableItems, isItemCollapsed } from '../src/content/hn-parser';

describe('hn-parser', () => {
  it('extracts story titles from HN list page without including sitebit domain badge', () => {
    document.body.innerHTML = `
      <table>
        <tr class="athing" id="42001">
          <td class="title">
            <span class="titleline">
              <a href="https://example.com/post">Show HN: A fast SQLite browser</a>
              <span class="sitebit comhead"> (<a href="from?site=example.com"><span class="sitestr">example.com</span></a>)</span>
            </span>
          </td>
        </tr>
        <tr class="athing" id="42002">
          <td class="title">
            <span class="titleline">
              <a href="item?id=42002">Ask HN: Favorite local LLM setup?</a>
            </span>
          </td>
        </tr>
      </table>
    `;

    const items = collectTranslatableItems(document);
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe('title-42001');
    expect(items[0].kind).toBe('title');
    expect(items[0].element.textContent).toBe('Show HN: A fast SQLite browser');
    expect(items[1].id).toBe('title-42002');
  });

  it('extracts item title, toptext, and comments and detects collapsed comments', () => {
    document.body.innerHTML = `
      <table class="fatitem">
        <tr class="athing" id="99001">
          <td class="title"><span class="titleline"><a href="item?id=99001">Ask HN: Best books on compilers?</a></span></td>
        </tr>
        <tr>
          <td><div class="toptext">Looking for practical compiler books.</div></td>
        </tr>
      </table>
      <table class="comment-tree">
        <tr class="athing comtr" id="99010">
          <td>
            <span class="comhead"><a href="user?id=alice">alice</a></span>
            <div class="comment"><div class="commtext c00">Crafting Interpreters is great!</div></div>
          </td>
        </tr>
        <tr class="athing comtr coll" id="99011">
          <td>
            <span class="comhead"><a href="user?id=bob">bob</a></span>
            <div class="comment noshow"><div class="commtext c00">Collapsed comment</div></div>
          </td>
        </tr>
      </table>
    `;

    const items = collectTranslatableItems(document);
    expect(items.map((i) => i.id)).toEqual(['title-99001', 'toptext-main', 'comment-99010', 'comment-99011']);
    expect(items[2].comheadEl).toBeDefined();
    expect(isItemCollapsed(items[2])).toBe(false);
    expect(isItemCollapsed(items[3])).toBe(true);
  });
});
