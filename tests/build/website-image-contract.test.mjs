import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { STANDALONE_UBUNTU_BASE_IMAGE } from '../../scripts/lib/standalone-release-contract.mjs';

const dockerfile = readFileSync(new URL('../../Dockerfile.website', import.meta.url), 'utf8');
const builder = readFileSync(new URL('../../scripts/build-website-image.mjs', import.meta.url), 'utf8');
const qualifier = readFileSync(new URL('../../scripts/qualify-website-nginx.mjs', import.meta.url), 'utf8');
const qualificationWorkflow = readFileSync(new URL('../../.github/workflows/standalone-qualification.yml', import.meta.url), 'utf8');

test('website container uses a digest-pinned static Nginx base and explicit OCI identity', () => {
  const [base, ...steps] = dockerfile.split(/\r?\n/);
  assert.equal(base, 'FROM ' + STANDALONE_UBUNTU_BASE_IMAGE);
  assert.match(dockerfile, /org\.opencontainers\.image\.source/);
  assert.match(dockerfile, /org\.opencontainers\.image\.revision/);
  assert.match(dockerfile, /com\.elevenid\.website\.route-contract-sha256/);
  assert.match(dockerfile, /COPY html\/ \/usr\/share\/nginx\/html\//);
  assert.doesNotMatch(steps.join('\n'), /marty-ui|marty-api-core|commerce-extension/i);
});

test('image builder requires exact production identity and never publishes to a registry', () => {
  assert.match(builder, /An exact production website source SHA is required/);
  assert.match(builder, /websiteBuildSelection/);
  assert.match(builder, /copyTreeNoSymlinks/);
  assert.match(builder, /docker, \[/);
  assert.match(builder, /'build', '--pull'/);
  assert.match(builder, /'image', 'inspect'/);
  assert.match(builder, /registry_published: false/);
  assert.doesNotMatch(builder, /'push'|docker push/);
  assert.match(builder, /pages === 'public' \? \['--provenance=false', '--sbom=false'\] : \[\]/);
});

test('production image health probe compares the actual newline returned by Nginx', () => {
  assert.ok(qualifier.includes(String.raw`response.body === 'ok\n'`));
  assert.ok(!qualifier.includes(String.raw`response.body === 'ok\\n'`));
});

test('production qualification checks out the exact source SHA used in release identity', () => {
  const exactRef = 'ref: ${{ github.event.pull_request.head.sha || github.sha }}';
  assert.ok(qualificationWorkflow.includes(exactRef));
  assert.ok(qualificationWorkflow.includes('MARTY_WEBSITE_SOURCE_SHA: ${{ github.event.pull_request.head.sha || github.sha }}'));
});

test('production HTTP qualification executes the built image with a read-only filesystem', () => {
  assert.match(qualifier, /elevenid-website:\$\{revision\}/);
  assert.match(qualifier, /docker\(\['image', 'inspect', image\]\)/);
  assert.match(qualifier, /'--read-only'/);
  assert.match(qualifier, /'--security-opt', 'no-new-privileges:true'/);
  assert.doesNotMatch(qualifier, /'--mount'/);
});
