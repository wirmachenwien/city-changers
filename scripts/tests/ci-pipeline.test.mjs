import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from 'yaml';

const load = file => parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8'));
const ci = load('.github/workflows/ci.yml');
const deploy = load('.github/workflows/deploy.yml');
const shared = load('.github/actions/validate-site/action.yml');
const action = './.github/actions/validate-site';
const verification = 'pnpm run audio:release --verify --allow-missing --allow-stale';

test('PR and production use the same unconditional validation action and build environment', () => {
  const validations = [ci, deploy].map(workflow => {
    const steps = workflow.jobs.build.steps.filter(step => step.uses === action);
    assert.equal(steps.length, 1);
    assert.equal(steps[0].if, undefined);
    assert.notEqual(steps[0]['continue-on-error'], true);
    assert.equal(workflow.jobs.build.if, undefined);
    assert.notEqual(workflow.jobs.build['continue-on-error'], true);
    return steps[0];
  });
  assert.deepEqual(validations[0].with, validations[1].with);
  assert.deepEqual(validations[0].env, validations[1].env);
  assert.equal(ci.permissions.contents, 'read');
  assert.equal(validations[0].env.GH_TOKEN, '${{ github.token }}');
  assert.ok(Object.hasOwn(ci.on, 'pull_request'));
  assert.equal(ci.on.pull_request?.paths, undefined);
  assert.equal(ci.on.pull_request?.['paths-ignore'], undefined);
  assert.deepEqual(ci.jobs.build.steps.map(step => step.uses), [
    'actions/checkout@v4', action, 'actions/upload-artifact@v4',
  ]);
});

test('shared validation fails closed on public release readiness before building', () => {
  const steps = shared.runs.steps;
  const verify = steps.findIndex(step => step.run === verification);
  const build = steps.findIndex(step => step.run === 'pnpm run build');
  assert.ok(verify >= 0 && build > verify);
  for (const step of steps) {
    assert.equal(step.if, undefined, step.name);
    assert.notEqual(step['continue-on-error'], true, step.name);
    assert.doesNotMatch(step.run ?? '', /audio:(?:generate|prepare)|--publish|\|\|\s*true/);
  }
  for (const command of ['pnpm run audio:test', 'pnpm run check:site', 'pnpm run check:glossary',
    'pnpm run check:config', 'node --test scripts/tests/ci-pipeline.test.mjs']) {
    assert.ok(steps.some(step => step.run === command), command);
  }
});

test('production cannot upload or deploy Pages before the shared gate succeeds', () => {
  const steps = deploy.jobs.build.steps;
  const validate = steps.findIndex(step => step.uses === action);
  const upload = steps.findIndex(step => step.uses?.startsWith('actions/upload-pages-artifact@'));
  const recheck = steps.findIndex(step => step.run === verification);
  assert.ok(upload > recheck && recheck > validate);
  assert.equal(deploy.jobs.deploy.needs, 'build');
  assert.equal(deploy.jobs.deploy.if, undefined);
  assert.equal(deploy.jobs.build.outputs.audio_status, '${{ steps.validation.outputs.audio_status }}');
  assert.equal(shared.outputs.audio_status.value, '${{ steps.audio-check.outputs.status }}');
  // Keep validations in the shared action. Only production side effects and
  // the last-moment public-release recheck belong outside it.
  assert.deepEqual(steps.filter(step => step.run).map(step => step.run), [
    'python3 design/scripts/publish-brand-release.py', verification,
  ]);
});
