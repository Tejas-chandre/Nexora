const test = require('node:test');
const assert = require('node:assert/strict');
const { isRequestOpen, isRequestVisibleToOrg } = require('./requestVisibility');

const now = new Date('2026-12-19T00:00:00.000Z');
const request = {
  _id: 'request-a',
  org_id: 'org-a',
  status: 'pending',
  deadline_hours: 2,
  created_at: new Date(now.getTime() - 60 * 60 * 1000),
  lat: 18.52,
  lng: 73.85,
};
const viewer = { _id: 'org-b', lat: 18.53, lng: 73.86 };
const owner = { lat: 18.52, lng: 73.85 };

test('only an open request within the selected radius is visible to another org', () => {
  assert.equal(isRequestOpen(request, now), true);
  assert.equal(isRequestVisibleToOrg(request, viewer, owner, 5, now), true);
  assert.equal(isRequestVisibleToOrg(request, viewer, owner, 0.1, now), false);
  assert.equal(isRequestVisibleToOrg(request, { ...viewer, _id: 'org-a' }, owner, 50, now), false);
});

test('expired or non-pending requests are not visible', () => {
  const expired = { ...request, created_at: new Date(now.getTime() - 3 * 60 * 60 * 1000) };
  assert.equal(isRequestOpen(expired, now), false);
  assert.equal(isRequestVisibleToOrg(expired, viewer, owner, 50, now), false);
  assert.equal(isRequestVisibleToOrg({ ...request, status: 'closed' }, viewer, owner, 50, now), false);
});

test('missing location preserves the existing unrestricted-distance behavior', () => {
  assert.equal(isRequestVisibleToOrg(request, { _id: 'org-b' }, owner, 0, now), true);
});
