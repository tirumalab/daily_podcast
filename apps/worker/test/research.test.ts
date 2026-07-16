import assert from 'node:assert/strict';
import test from 'node:test';
import { extractArticleText } from '../src/research.ts';

test('article extraction prefers the article and removes executable chrome', () => {
  const html = '<nav>Menu</nav><article><h1>AI launch</h1><p>A useful &amp; factual paragraph.</p><script>bad()</script></article><footer>Legal</footer>';
  assert.equal(extractArticleText(html), 'AI launch A useful & factual paragraph.');
});
