import assert from 'node:assert/strict';
import { lstatSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  agentWebsiteAdaptation, accessibilityWebsiteAdaptation, homepageAlignmentWebsiteAdaptation,
  assertAccessibilityBytes, assertAgentWebsiteAdaptation,
} from './fixtures/website-agent-adaptation.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));
const original = read('contracts/extraction-provenance.json');
const previous = read('contracts/website-agent-protocol-adaptation.json');
const expectedPaths = [
  'ui/src/components/common/LanguageSwitcher.jsx',
  'ui/src/components/LandingPageContent.jsx',
  ...['de', 'en', 'es', 'fr', 'ja', 'nl'].map((locale) =>
    `ui/public/locales/${locale}/common.json`),
].sort();

function priorIdentity(path) {
  const continued = previous.adapted_files.find((entry) => entry.path === path);
  if (continued) return {
    originalBlob: continued.source_original_blob, previousBlob: continued.current_blob,
  };
  const initial = original.files.find((entry) => entry.target_path === path);
  assert.ok(initial, path);
  return { originalBlob: initial.git_blob_sha1, previousBlob: initial.git_blob_sha1 };
}

test('accessibility repairs continue exact source history for eight reviewed files', () => {
  const record = accessibilityWebsiteAdaptation;
  assert.equal(record.schema_version, 1);
  assert.equal(record.purpose, 'post-extraction-adaptation-record');
  assert.equal(record.source_repository, 'ElevenID/marty-ui');
  assert.equal(record.immutable_source_commit, 'df6ec6c4bfee803d89c54e9333297f29f378cee3');
  assert.equal(record.extends, 'contracts/website-agent-protocol-adaptation.json');
  assert.equal(record.previous_website_source, 'fc6bdc6b3e319efce7e2fa5002a5b600b1a8a77b');
  assert.deepEqual(record.adapted_files.map((entry) => entry.path).sort(), expectedPaths);
  assert.equal(homepageAlignmentWebsiteAdaptation.schema_version, 1);
  assert.equal(homepageAlignmentWebsiteAdaptation.purpose, 'post-extraction-adaptation-record');
  assert.equal(homepageAlignmentWebsiteAdaptation.extends, 'contracts/website-accessibility-adaptation.json');
  assert.equal(homepageAlignmentWebsiteAdaptation.previous_website_source, '7ad130572632efb33bb21a7c716d2613795a1f77');
  assert.deepEqual(homepageAlignmentWebsiteAdaptation.adapted_files.map((entry) => entry.path), [
    'ui/src/components/LandingPageContent.jsx',
  ]);
  for (const entry of record.adapted_files) {
    const file = new URL(entry.path, root);
    assert.ok(lstatSync(file).isFile() && !lstatSync(file).isSymbolicLink(), entry.path);
    const agentEntry = agentWebsiteAdaptation.adapted_files.find((item) => item.path === entry.path);
    assertAgentWebsiteAdaptation(entry.path, agentEntry ? {
      originalBlob: agentEntry.source_original_blob,
      previousBlob: agentEntry.previous_extracted_blob,
    } : priorIdentity(entry.path));
  }
});

test('an unrecorded same-size source change is rejected', () => {
  const entry = accessibilityWebsiteAdaptation.adapted_files.find(
    (item) => item.path === 'ui/src/components/common/LanguageSwitcher.jsx',
  );
  const bytes = Buffer.from(readFileSync(new URL(entry.path, root)));
  bytes[0] ^= 1;
  assert.throws(() => assertAccessibilityBytes(entry, priorIdentity(entry.path), bytes));
});

test('a mismatched predecessor cannot bypass the accessibility continuation', () => {
  const entry = homepageAlignmentWebsiteAdaptation.adapted_files.find(
    (item) => item.path === 'ui/src/components/LandingPageContent.jsx',
  );
  const bytes = readFileSync(new URL(entry.path, root));
  assert.throws(() => assertAccessibilityBytes(entry, {
    originalBlob: entry.source_original_blob, previousBlob: '0'.repeat(40),
  }, bytes));
});
