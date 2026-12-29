'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../beta/rebel-scout.user.js'), 'utf8');
const workDate = '2027-01-14';

function section(start, end) {
  return source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)));
}

function staffingHarness({ stable = true, sweepComplete = true, unassigned = 1, signupQuality = 'good', accepted = true, rowDate = workDate, receiptDate = workDate } = {}) {
  const state = {};
  const rows = Array.from({ length: 45 }, (_, i) => ({
    assignmentGroup: i < unassigned ? '' : 'Unit ' + (i % 15),
  }));
  let payload;
  const scrape = new Function(
    'state', 'clean', 'startObservation', 'waitStable', 'domDisplayedDate', 'sweep',
    'regularCensusRows', 'explicitGroupLabel', 'censusUnresolvedRegularRows', 'loadingVisible',
    'independentlyVerifyStableRoster', 'MIN_ROWS', 'MIN_REGULAR', 'MIN_GROUPS', 'hash32',
    'VERSION', 'sendCapture', 'reportGroupEvidence', 'status', 'stopObservation',
    section('async function performScrape(options={})', 'function scrapeNow(') + '\nreturn performScrape;',
  )(state, String, () => {}, async () => stable, () => rowDate, async () => ({ rows, scrollSweepComplete: sweepComplete }),
    data => data, group => group, data => data.filter(row => !row.assignmentGroup), () => false,
    async () => false, 24, 15, 6, () => 'fixture',
    '1.1.58', async data => {
      payload = data;
      return { staffing: {
        accepted, batchId: data.batchId, quality: unassigned || !stable || !sweepComplete ? 'partial' : 'good',
        signups: [{ workDate: receiptDate, batchId: 'signup:' + data.batchId + ':' + receiptDate, accepted: true, quality: signupQuality }],
      } };
    }, () => {}, () => state, () => {});
  const collect = new Function('waitForTargetDate', 'wait', 'window',
    section('async function collectStaffing(', 'async function collectOvertime(') + '\nreturn collectStaffing;',
  )(async () => {}, async () => {}, { MVCI_REBEL_SCOUT_STAFFING: { scrapeNow: scrape } });
  return { state, collect, payload: () => payload };
}

test('stable partial staffing remains partial and the exact verified signup receipt is retained', async () => {
  const harness = staffingHarness();
  const result = await harness.collect(workDate);
  assert.equal(harness.payload().captureComplete, false);
  assert.equal(harness.state.lastCapture.quality, 'partial');
  assert.equal(result.sourceReview, true);
  assert.match(result.message, /1 regular duty row has no verified assignment/);
  assert.match(result.message, /OT signups verified/);
});

test('incomplete, rejected or mismatched receipts still fail', async () => {
  for (const data of [
    { stable: false }, { sweepComplete: false }, { accepted: false }, { signupQuality: 'partial' },
    { receiptDate: '2027-01-15' }, { rowDate: '2027-01-15' },
  ]) {
    await assert.rejects(staffingHarness(data).collect(workDate), /full-census verification|not requested/);
  }
});

test('a signup repair cannot succeed from staffing alone', async () => {
  const harness = staffingHarness({ unassigned: 0, signupQuality: 'partial' });
  assert.match((await harness.collect(workDate)).message, /45 regular full-duty/);
  await assert.rejects(harness.collect(workDate, true), /OT signup list.*did not pass verification/);
});

test('source reviews are recorded once and collection errors still retry', async () => {
  const state = {};
  const q = { active: true, index: 0, items: [{ type: 'staffing', workDate }, { type: 'staffing', workDate: '2027-01-15', reason: 'missing_signup_repair' }] };
  const calls = [];
  const runQueue = new Function('state','queue','ownLock','saveStatus','pulseLock','finishOrExtend','itemKey',
    'navigateFor','collectStaffing','collectOvertime','clean','saveQueue','MAX_ATTEMPTS','wait','document','render',
    section('async function runQueue(){','async function startSync(') + '\nreturn runQueue;',
  )(state, () => q, () => true, () => {}, () => {}, async () => true, item => 'staffing:' + item.workDate,
    async () => true, async (date, requiresSignup) => {
      calls.push([date, requiresSignup]);
      if (date === workDate) return { sourceReview: true, message: 'Needs review' };
      throw new Error('OT signup list unavailable');
    }, async () => {}, String, () => {}, 3, async () => {}, {}, () => {});
  await runQueue();
  assert.equal(calls.filter(([date]) => date === workDate).length, 1);
  assert.equal(calls.filter(([date, requiresSignup]) => date !== workDate && requiresSignup).length, 3);
  assert.deepEqual(q.successKeys, []);
  assert.equal(q.results[0].sourceReview, true);
  assert.deepEqual(q.finalFailures, [{ key: 'staffing:2027-01-15', message: 'OT signup list unavailable', attempts: 3, requiresSignup: true }]);
});

test('the summary counts each staffing review once and excludes it from failures', async () => {
  const messages = [];
  const q = { schemaVersion: 3, startedAt: Date.now(), successKeys: [], results: [{key: 'staffing:' + workDate, sourceReview: true}] };
  const finish = new Function('syncPlanReliable','reconcileVerifiedStaffingFailures','saveQueue','releaseLock','recordDailyReview','saveStatus',
    section('function staffingReviewDates(', 'async function runQueue(){') + '\nreturn finishOrExtend;',
  )(async () => ({ worklist: [], deferredSourceReview: [workDate] }), () => 0, () => {}, () => {}, () => {}, (...args) => messages.push(args));
  await finish(q);
  assert.match(messages[0][0], /0 checks verified\. 1 staffing date needs assignment review/);
  assert.doesNotMatch(messages[0][0], /failed/);
  assert.equal(messages[0][1], 'info');
});
