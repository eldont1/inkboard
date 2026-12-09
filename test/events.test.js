const { test, after } = require('node:test');
const assert = require('node:assert/strict');

const BASE = process.env.TEST_URL || 'http://localhost:3001/api';

// same helper as todos.test.js
async function request(method, path, body) {
  const res = await fetch(BASE + path, {
    method: method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// ids of every event the tests create, so they can be deleted at the end
const created = [];

// create an event for a test that needs one to already exist
async function createEvent(fields) {
  const { status, data } = await request('POST', '/events', fields);
  assert.equal(status, 201, `setup failed: could not create event (${data.error})`);
  created.push(data._id);
  return data;
}

// clean up after all tests, so the test database doesn't keep growing
after(async () => {
  for (const id of created) await request('DELETE', `/events/${id}`);
});

// Times are full ISO strings with Z (UTC), the way the browser will send them
// (toISOString()), so these tests mean the same thing on any machine's time zone.
// The year 2099 keeps them away from any real events in the test database.
const DEC10_6PM = '2099-12-10T18:00:00.000Z';
const DEC10_7PM = '2099-12-10T19:00:00.000Z';
const DEC10_5PM = '2099-12-10T17:00:00.000Z';

// ---------------------- REQUIRED FIELDS ---------------------------------------

test('creating an event needs a title and a valid start', async (t) => {
  await t.test('no title -> 400', async () => {
    const { status, data } = await request('POST', '/events', { start: DEC10_6PM });
    if (data._id) created.push(data._id);
    assert.equal(status, 400);
    assert.ok(data.error);
  });

  await t.test('no start -> 400', async () => {
    const { status, data } = await request('POST', '/events', { title: 'No start' });
    if (data._id) created.push(data._id);
    assert.equal(status, 400);
    assert.ok(data.error);
  });

  await t.test("start 'banana' -> 400", async () => {
    const { status, data } = await request('POST', '/events', { title: 'Bad start', start: 'banana' });
    if (data._id) created.push(data._id);
    assert.equal(status, 400);
    assert.ok(data.error);
  });
});

test('a valid event is created with the default allDay', async () => {
  const event = await createEvent({ title: 'Lab 8 due', start: DEC10_6PM, end: DEC10_7PM });
  assert.equal(event.title, 'Lab 8 due');
  assert.equal(event.start, DEC10_6PM); // the same moment comes back
  assert.equal(event.end, DEC10_7PM);
  assert.equal(event.allDay, false);
});

// ---------------------- END vs START (the route check) ------------------------

test('POST: end before start is rejected', async () => {
  const { status, data } = await request('POST', '/events', { title: 'Backwards', start: DEC10_6PM, end: DEC10_5PM });
  if (data._id) created.push(data._id);
  assert.equal(status, 400);
  assert.equal(data.error, 'End must not be before start');
});

test('POST: end equal to start is allowed (a zero-length event)', async () => {
  const event = await createEvent({ title: 'Instant', start: DEC10_6PM, end: DEC10_6PM });
  assert.equal(event.end, DEC10_6PM);
});

// The case a schema validator with findByIdAndUpdate would miss:
// the request only has ONE of the two dates, so the route must compare with the stored one.
test('PUT: a partial update is checked against the stored dates', async (t) => {
  await t.test('only end, moved before the stored start -> 400, unchanged', async () => {
    const event = await createEvent({ title: 'Move my end', start: DEC10_6PM, end: DEC10_7PM });
    const { status, data } = await request('PUT', `/events/${event._id}`, { end: DEC10_5PM });
    assert.equal(status, 400);
    assert.equal(data.error, 'End must not be before start');

    const reloaded = await request('GET', `/events/${event._id}`);
    assert.equal(reloaded.data.end, DEC10_7PM);
  });

  await t.test('only start, moved after the stored end -> 400, unchanged', async () => {
    const event = await createEvent({ title: 'Move my start', start: DEC10_5PM, end: DEC10_6PM });
    const { status, data } = await request('PUT', `/events/${event._id}`, { start: DEC10_7PM });
    assert.equal(status, 400);
    assert.equal(data.error, 'End must not be before start');

    const reloaded = await request('GET', `/events/${event._id}`);
    assert.equal(reloaded.data.start, DEC10_5PM);
  });

  await t.test('only end, moved to a valid time -> 200', async () => {
    const event = await createEvent({ title: 'Extend me', start: DEC10_5PM, end: DEC10_6PM });
    const { status, data } = await request('PUT', `/events/${event._id}`, { end: DEC10_7PM });
    assert.equal(status, 200);
    assert.equal(data.end, DEC10_7PM);
    assert.equal(data.start, DEC10_5PM); // untouched
  });
});

test('PUT: end can be cleared with null', async () => {
  const event = await createEvent({ title: 'Clear my end', start: DEC10_6PM, end: DEC10_7PM });
  const { status, data } = await request('PUT', `/events/${event._id}`, { end: null });
  assert.equal(status, 200);
  assert.equal(data.end, null);
});

// PUT uses load + save, so the whole document is validated (no runValidators needed)
test('PUT: a blank title is rejected and nothing changes', async () => {
  const event = await createEvent({ title: 'Keep this title', start: DEC10_6PM });
  const { status, data } = await request('PUT', `/events/${event._id}`, { title: '   ' });
  assert.equal(status, 400);
  assert.ok(data.error);

  const reloaded = await request('GET', `/events/${event._id}`);
  assert.equal(reloaded.data.title, 'Keep this title');
});

test('PUT: an empty update is rejected', async () => {
  const event = await createEvent({ title: 'Nothing to change', start: DEC10_6PM });
  const { status, data } = await request('PUT', `/events/${event._id}`, {});
  assert.equal(status, 400);
  assert.equal(data.error, 'No fields to update');
});

// ---------------------- DATE RANGE (?from=&to=) --------------------------------

// One "month": March 2099 (UTC). Each event is placed to test one rule of "overlaps".
test('?from=&to= returns events that overlap the range, earliest first', async () => {
  const from = '2099-03-01T00:00:00.000Z';
  const to = '2099-04-01T00:00:00.000Z';

  const inside = await createEvent({ title: 'Inside', start: '2099-03-15T12:00:00.000Z', end: '2099-03-15T13:00:00.000Z' });
  const noEnd = await createEvent({ title: 'Inside, no end', start: '2099-03-20T12:00:00.000Z' });
  const spansStart = await createEvent({ title: 'Starts in Feb, ends in March', start: '2099-02-27T12:00:00.000Z', end: '2099-03-02T12:00:00.000Z' });
  const before = await createEvent({ title: 'All in Feb', start: '2099-02-10T12:00:00.000Z', end: '2099-02-11T12:00:00.000Z' });
  const beforeNoEnd = await createEvent({ title: 'Feb, no end', start: '2099-02-12T12:00:00.000Z' });
  const after = await createEvent({ title: 'April', start: '2099-04-05T12:00:00.000Z' });
  const atTo = await createEvent({ title: 'Starts exactly at to', start: to });

  const { status, data } = await request('GET', `/events?from=${from}&to=${to}`);
  assert.equal(status, 200);
  const ids = data.map(e => e._id);

  // included
  assert.ok(ids.includes(inside._id), 'an event inside the range should be included');
  assert.ok(ids.includes(noEnd._id), 'an event with no end, starting inside, should be included');
  assert.ok(ids.includes(spansStart._id), 'an event that starts before but ends inside should be included');
  // left out
  assert.ok(!ids.includes(before._id), 'an event that ended before the range should be left out');
  assert.ok(!ids.includes(beforeNoEnd._id), 'an event with no end, before the range, should be left out');
  assert.ok(!ids.includes(after._id), 'an event after the range should be left out');
  assert.ok(!ids.includes(atTo._id), 'to is exclusive: an event starting exactly at to is left out');

  // sorted by start: our three appear in start order
  const order = [spansStart._id, inside._id, noEnd._id];
  const positions = order.map(id => ids.indexOf(id));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b), 'results should be sorted by start');
});

test('an unreadable from or to is rejected', async (t) => {
  await t.test('?from=banana -> 400', async () => {
    const { status, data } = await request('GET', '/events?from=banana');
    assert.equal(status, 400);
    assert.equal(data.error, 'from and to must be valid dates');
  });

  await t.test('?to=banana -> 400', async () => {
    const { status, data } = await request('GET', '/events?to=banana');
    assert.equal(status, 400);
    assert.equal(data.error, 'from and to must be valid dates');
  });
});

// ---------------------- LIMIT (?limit=) ----------------------------------------

// Year 2098 so nothing else in the test database falls in this range
test('?limit= returns at most that many, earliest first', async () => {
  const first = await createEvent({ title: 'Limit 1', start: '2098-05-01T12:00:00.000Z' });
  const second = await createEvent({ title: 'Limit 2', start: '2098-05-02T12:00:00.000Z' });
  const third = await createEvent({ title: 'Limit 3', start: '2098-05-03T12:00:00.000Z' });

  const range = 'from=2098-05-01T00:00:00.000Z&to=2098-06-01T00:00:00.000Z';
  const { status, data } = await request('GET', `/events?${range}&limit=2`);
  assert.equal(status, 200);
  assert.deepEqual(data.map(e => e._id), [first._id, second._id], 'the two earliest, in order');
  assert.ok(!data.some(e => e._id === third._id));
});

test('a bad limit is rejected', async (t) => {
  for (const value of ['banana', '0', '-3', '2.5', '51', '']) {
    await t.test(`?limit=${value} -> 400`, async () => {
      const { status, data } = await request('GET', `/events?limit=${value}`);
      assert.equal(status, 400);
      assert.equal(data.error, 'Limit must be integer between 1 and 50');
    });
  }
});

// ---------------------- IDS ----------------------------------------------------

test('an invalid id is rejected (400)', async (t) => {
  await t.test('GET', async () => {
    const { status, data } = await request('GET', '/events/hello');
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid event id');
  });

  await t.test('PUT', async () => {
    const { status, data } = await request('PUT', '/events/hello', { title: 'x' });
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid event id');
  });

  await t.test('DELETE', async () => {
    const { status, data } = await request('DELETE', '/events/hello');
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid event id');
  });
});

test('an event that does not exist gets 404', async (t) => {
  const event = await createEvent({ title: 'ID Test', start: DEC10_6PM });
  const eventId = event._id;
  const del = await request('DELETE', `/events/${eventId}`);
  assert.equal(del.status, 200, 'setup failed: could not delete the event');

  await t.test('GET', async () => {
    const { status, data } = await request('GET', `/events/${eventId}`);
    assert.equal(status, 404);
    assert.equal(data.error, 'Event not found');
  });

  await t.test('PUT', async () => {
    const { status, data } = await request('PUT', `/events/${eventId}`, { title: 'x' });
    assert.equal(status, 404);
    assert.equal(data.error, 'Event not found');
  });

  await t.test('DELETE', async () => {
    const { status, data } = await request('DELETE', `/events/${eventId}`);
    assert.equal(status, 404);
    assert.equal(data.error, 'Event not found');
  });
});

// ---------------------- OUTSIDE THE BOX ---------------------------------------

test('a partial update leaves the other fields alone', async () => {
  const event = await createEvent({ title: 'Partial', start: DEC10_6PM, end: DEC10_7PM, description: 'keep me' });
  const { status, data } = await request('PUT', `/events/${event._id}`, { allDay: true });
  assert.equal(status, 200);
  assert.equal(data.allDay, true);
  assert.equal(data.title, 'Partial');
  assert.equal(data.description, 'keep me');
  assert.equal(data.start, DEC10_6PM);
  assert.equal(data.end, DEC10_7PM);
});

test('clients cannot set fields they should not', async () => {
  const fakeId = '000000000000000000000001';
  const { status, data } = await request('POST', '/events', {
    title: 'Sneaky', start: DEC10_6PM, _id: fakeId, createdAt: '2000-01-01T00:00:00.000Z'
  });
  if (data._id) created.push(data._id);
  assert.equal(status, 201);
  assert.notEqual(data._id, fakeId, 'the server should choose the id');
  assert.notEqual(new Date(data.createdAt).getFullYear(), 2000, 'createdAt should be now, not backdated');
});

// A Date is a moment: a time sent with a different zone offset is the same moment,
// and it always comes back in UTC (Z). This is why the browser can send toISOString().
test('a start sent with a time zone offset is stored as the same moment', async () => {
  const event = await createEvent({ title: 'Offset', start: '2099-12-10T20:00:00.000+02:00' });
  assert.equal(event.start, '2099-12-10T18:00:00.000Z');
});

test('titles and descriptions are trimmed', async () => {
  const event = await createEvent({ title: '  Lab 8  ', start: DEC10_6PM, description: '  room 120  ' });
  assert.equal(event.title, 'Lab 8');
  assert.equal(event.description, 'room 120');
});
