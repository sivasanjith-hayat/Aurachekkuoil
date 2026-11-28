import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_FAQ_ITEMS,
  buildFaqPageJsonLd,
  countHomeFaqsByCategory,
  filterHomeFaqs,
} from './homeFaqData.ts';

test('HOME_FAQ_ITEMS covers cold-pressed benefits, wooden chekku process, purity, and ordering', () => {
  const counts = countHomeFaqsByCategory(HOME_FAQ_ITEMS);
  assert.ok(counts.all >= 7);
  assert.ok(counts.benefits >= 2);
  assert.ok(counts.process >= 2);
  assert.ok(counts.purity >= 2);
  assert.ok(counts.ordering >= 1);
  assert.equal(
    counts.benefits + counts.process + counts.purity + counts.ordering,
    counts.all
  );
});

test('filterHomeFaqs narrows dynamically by category and multi-term search query', () => {
  const processOnly = filterHomeFaqs(HOME_FAQ_ITEMS, 'process', '');
  assert.ok(processOnly.length >= 2);
  assert.ok(processOnly.every((item) => item.category === 'process'));

  const vaagaiMatches = filterHomeFaqs(HOME_FAQ_ITEMS, 'all', 'Vaagai 14 RPM');
  assert.equal(vaagaiMatches.length, 1);
  assert.equal(vaagaiMatches[0].id, 'how-wooden-chekku-works');

  const noMatch = filterHomeFaqs(HOME_FAQ_ITEMS, 'all', 'xyz-nonexistent-query');
  assert.equal(noMatch.length, 0);
});

test('filterHomeFaqs supports Tamil query matching as well', () => {
  const tamilMatches = filterHomeFaqs(HOME_FAQ_ITEMS, 'all', 'கருப்பட்டி', 'ta');
  assert.equal(tamilMatches.length, 1);
  assert.equal(tamilMatches[0].id, 'why-palm-jaggery-in-sesame');
});

test('buildFaqPageJsonLd generates valid Schema.org FAQPage structured data', () => {
  const schema = buildFaqPageJsonLd(HOME_FAQ_ITEMS, 'en', 'https://aurachekku.in/');
  assert.equal(schema['@context'], 'https://schema.org');
  assert.equal(schema['@type'], 'FAQPage');
  assert.equal(schema['@id'], 'https://aurachekku.in/#faq');
  assert.equal(schema.inLanguage, 'en-IN');

  const mainEntity = schema.mainEntity as Array<Record<string, unknown>>;
  assert.equal(mainEntity.length, HOME_FAQ_ITEMS.length);
  for (const entry of mainEntity) {
    assert.equal(entry['@type'], 'Question');
    assert.equal(typeof entry.name, 'string');
    assert.ok((entry.name as string).length > 10);
    const answer = entry.acceptedAnswer as Record<string, unknown>;
    assert.equal(answer['@type'], 'Answer');
    assert.equal(typeof answer.text, 'string');
    assert.ok((answer.text as string).length > 30);
  }
});
