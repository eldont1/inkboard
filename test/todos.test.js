const { test, after } = require('node:test');
const assert = require('node:assert/strict');

const BASE = process.env.TEST_URL || 'http://localhost:3001/api';

// like the api function in boards.html
async function request(method, path, body) {
  const res = await fetch(BASE + path, {
    method: method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

// ids of every to-do the tests create, so they can be deleted at the end
const created = [];

// create a to-do for a test that needs one to already exist
async function createTodo(fields) {
  const { status, data } = await request('POST', '/todos', fields);
  assert.equal(status, 201, `setup failed: could not create to-do (${data.error})`);
  created.push(data._id);
  return data;
}

// clean up after all tests, so the test database doesn't keep growing
after(async () => {
  for (const id of created) await request('DELETE', `/todos/${id}`);
});

// ---------------------- TEST TO-DO --------------------------------------------

test('creating a todo without a title is rejected', async () => {
  const { status, data } = await request('POST', '/todos', { notes: 'no title here' });
  assert.equal(status, 400);
  assert.ok(data.error);
});

test('creating a todo with a well formed due date passes', async () => {
  const { status, data } = await request('POST', '/todos', { title: 'TestDate', dueDate: '2026-12-05' });
  if (data._id) created.push(data._id);
  assert.equal(status, 201);
  assert.equal(data.dueDate, '2026-12-05'); // stored exactly as sent
  assert.ok(data._id);                      // it really reached the database
});

// ?done filter: the query value is the TEXT 'true'/'false', not a boolean
test('?done=true returns only finished to-dos', async () => {
  const finished = await createTodo({ title: 'Finished task' });
  const open = await createTodo({ title: 'Open task' });
  await request('PUT', `/todos/${finished._id}`, { done: true });

  const { status, data } = await request('GET', '/todos?done=true');
  assert.equal(status, 200);
  const ids = data.map(t => t._id);
  // no counts: other to-dos may exist, so check the rule and our two items
  assert.ok(data.every(t => t.done === true), 'every result should be done');
  assert.ok(ids.includes(finished._id), 'the finished to-do should be included');
  assert.ok(!ids.includes(open._id), 'the open to-do should be left out');
});

test('?done=false returns only unfinished to-dos', async () => {
  const finished = await createTodo({ title: 'Finished task' });
  const open = await createTodo({ title: 'Open task' });
  await request('PUT', `/todos/${finished._id}`, { done: true });

  const { status, data } = await request('GET', '/todos?done=false');
  assert.equal(status, 200);
  const ids = data.map(t => t._id);
  assert.ok(data.every(t => t.done === false), 'every result should be not done');
  assert.ok(ids.includes(open._id), 'the open to-do should be included');
  assert.ok(!ids.includes(finished._id), 'the finished to-do should be left out');
});

// PUT validation: these only fail if the route uses runValidators: true
test('updating a to-do to a blank title is rejected', async () => {
  const todo = await createTodo({ title: 'Keep this title' });

  const { status, data } = await request('PUT', `/todos/${todo._id}`, { title: '' });
  assert.equal(status, 400);
  assert.ok(data.error);

  // the failed update must not have changed anything
  const reloaded = await request('GET', `/todos/${todo._id}`);
  assert.equal(reloaded.data.title, 'Keep this title');
});

test('updating a to-do to a badly formatted due date is rejected', async () => {
  const todo = await createTodo({ title: 'Date test', dueDate: '2026-12-05' });

  const { status, data } = await request('PUT', `/todos/${todo._id}`, { dueDate: '12/05/2026' });
  assert.equal(status, 400);
  assert.ok(data.error);

  const reloaded = await request('GET', `/todos/${todo._id}`);
  assert.equal(reloaded.data.dueDate, '2026-12-05');
});

// router.param checks every :id route, so one parent test covers all three.
// Each subtest is reported on its own line, and one failing doesn't stop the others.
test('an invalid id is rejected (400)', async (t) => {
  await t.test('GET', async () => {
    const { status, data } = await request('GET', '/todos/hello');
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid todo id');
  });

  await t.test('PUT', async () => {
    // send a real field, or the empty-PUT check answers 400 for a different reason
    const { status, data } = await request('PUT', '/todos/hello', { title: 'x' });
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid todo id');
  });

  await t.test('DELETE', async () => {
    const { status, data } = await request('DELETE', '/todos/hello');
    assert.equal(status, 400);
    assert.equal(data.error, 'Invalid todo id');
  });
});

// each route has its OWN null check, so each one gets its own subtest
test('a to-do that does not exist gets 404', async (t) => {
  // setup, shared by all three subtests: a real id that no longer points at anything
  const todo = await createTodo({ title: 'ID Test' });
  const todoid = todo._id;
  const del = await request('DELETE', `/todos/${todoid}`);
  assert.equal(del.status, 200, 'setup failed: could not delete the to-do');

  await t.test('GET', async () => {
    const { status, data } = await request('GET', `/todos/${todoid}`);
    assert.equal(status, 404);
    assert.equal(data.error, 'Todo not found');
  });

  await t.test('PUT', async () => {
    // a real field again, so the request gets past the empty-PUT check to the lookup
    const { status, data } = await request('PUT', `/todos/${todoid}`, { title: 'x' });
    assert.equal(status, 404);
    assert.equal(data.error, 'Todo not found');
  });

  await t.test('DELETE', async () => {
    // deleting twice: the second time, there's nothing left to delete
    const { status, data } = await request('DELETE', `/todos/${todoid}`);
    assert.equal(status, 404);
    assert.equal(data.error, 'Todo not found');
  });
});

// ---------------------- OUTSIDE THE BOX ---------------------------------------
// promises the code makes implicitly, not just its if statements

// pickTodoFields only copies fields that were sent (!== undefined)
test('a partial update leaves the other fields alone', async () => {
  const todo = await createTodo({ title: 'Partial', notes: 'keep me', dueDate: '2026-12-05' });

  const { status, data } = await request('PUT', `/todos/${todo._id}`, { done: true });
  assert.equal(status, 200);
  assert.equal(data.done, true);
  assert.equal(data.title, 'Partial');
  assert.equal(data.notes, 'keep me');
  assert.equal(data.dueDate, '2026-12-05');
});

// pickTodoFields is an allowlist: everything else in the body is dropped
test('clients cannot set fields they should not', async (t) => {
  await t.test('POST ignores _id and createdAt', async () => {
    const fakeId = '000000000000000000000001';
    const { status, data } = await request('POST', '/todos', {
      title: 'Sneaky', _id: fakeId, createdAt: '2000-01-01T00:00:00.000Z'
    });
    if (data._id) created.push(data._id);
    assert.equal(status, 201);
    assert.notEqual(data._id, fakeId, 'the server should choose the id');
    assert.notEqual(new Date(data.createdAt).getFullYear(), 2000, 'createdAt should be now, not backdated');
  });

  await t.test('PUT ignores $ update operators', async () => {
    const todo = await createTodo({ title: 'Do not unset me' });
    const { status, data } = await request('PUT', `/todos/${todo._id}`, { $unset: { title: 1 } });
    // nothing allowed was sent, so it's an empty update
    assert.equal(status, 400);
    assert.equal(data.error, 'No fields to update');

    const reloaded = await request('GET', `/todos/${todo._id}`);
    assert.equal(reloaded.data.title, 'Do not unset me');
  });
});

// "no due date" is null, and null must get through pickTodoFields and the match rule
test('a due date can be cleared with null', async () => {
  const todo = await createTodo({ title: 'Clear my date', dueDate: '2026-12-05' });

  const { status, data } = await request('PUT', `/todos/${todo._id}`, { dueDate: null });
  assert.equal(status, 200);
  assert.equal(data.dueDate, null);
});

// Mongoose converts values it can, and rejects ones it can't (CastError -> 400)
test('done is converted to a boolean, or rejected', async (t) => {
  await t.test("the text 'true' becomes the boolean true", async () => {
    const todo = await createTodo({ title: 'Cast me' });
    const { status, data } = await request('PUT', `/todos/${todo._id}`, { done: 'true' });
    assert.equal(status, 200);
    assert.equal(data.done, true); // strict: the boolean, not the string
  });

  await t.test("'banana' is rejected", async () => {
    const todo = await createTodo({ title: 'Cast me too' });
    const { status, data } = await request('PUT', `/todos/${todo._id}`, { done: 'banana' });
    assert.equal(status, 400);
    assert.ok(data.error);
  });
});

// trim runs before required, so spaces-only counts as empty
test('titles are trimmed', async (t) => {
  await t.test('outer spaces are removed', async () => {
    const todo = await createTodo({ title: '  Lab 8  ' });
    assert.equal(todo.title, 'Lab 8');
  });

  await t.test('a spaces-only title is rejected', async () => {
    const { status, data } = await request('POST', '/todos', { title: '     ' });
    if (data._id) created.push(data._id);
    assert.equal(status, 400);
    assert.ok(data.error);
  });
});

// KNOWN LIMITATION, on purpose: the schema checks the date's shape, not the calendar.
// If real date checking is ever added, this test should flip to expect 400.
test('known limit: an impossible date with the right shape is accepted', async () => {
  const { status, data } = await request('POST', '/todos', { title: 'Month 13', dueDate: '2026-13-45' });
  if (data._id) created.push(data._id);
  assert.equal(status, 201);
  assert.equal(data.dueDate, '2026-13-45');
});

