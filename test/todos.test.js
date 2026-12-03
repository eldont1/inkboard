const { test } = require('node:test');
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

// ---------------------- TEST TO-DO --------------------------------------------

test('creating a todo without a title is rejected', async () => {
    const { status, data } = await request('POST', '/todos', { notes: 'no title here' });
    assert.equal(status, 400);
    assert.ok(data.error);
});