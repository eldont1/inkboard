# A tour of Inkboard

Inkboard is a personal whiteboard with a to-do list and a calendar, built with Express, MongoDB (Mongoose) and plain HTML, CSS and JavaScript, with no front-end framework. This tour goes through the parts of the code I found most interesting to build, mostly the browser scripts. Each stop is meant to take under a minute to talk through.

| Where | What it is |
|---|---|
| `server.js`, `routes/`, `models/` | the API: boards, to-dos, events |
| `public/api.js` | small helpers every page loads (`api()`, date helpers) |
| `public/board.html` | the drawing editor |
| `public/todos.html` | the to-do list with its side panel |
| `public/calendar.html` | the month calendar and event editor |
| `public/index.html` | the home dashboard |
| `test/` | automated API tests |

---

## 1. One request, two awaits (`api.js`)

Every page talks to the server through one small helper, `api()`. It has **two `await`s for a single request**, because a response arrives in two parts:

```js
async function api(url, options = {}) {
  let res;
  try {
    res = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  } catch {
    throw new Error('Could not reach the server');   // fetch only rejects when the network fails
  }
  const data = await res.json().catch(() => ({}));   // second wait: the body
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
```

- **`await fetch(...)` finishes as soon as the headers arrive.** At that point the status code is known, but the body may still be downloading.
- **`await res.json()` waits for the rest of the body**, then parses it. For a big board full of strokes, this is the slow half.
- **`fetch` doesn't treat 404 or 400 as errors**: it only fails if the server can't be reached at all. So the helper checks `res.ok` itself, and throws the server's own message ("Todo not found", "End must not be before start"). Every page can then use one `try`/`catch` and show `err.message`.
- `.catch(() => ({}))` covers a response that isn't JSON, so a strange reply becomes "Request failed (502)" instead of a parsing crash.

## 2. A drawing is data, not a picture (`board.html`)

A board isn't saved as an image. Each stroke is saved as a list of points, and the picture is redrawn from that list whenever it's needed.

The canvas is always 1600×1000 inside, but CSS shrinks it to fit the screen, so every pointer position is converted into canvas coordinates first. A board drawn on a laptop then lines up the same on a phone:

```js
function toCanvasPoint(e) {
  const rect = canvas.getBoundingClientRect();   // where the canvas is on screen right now
  return [
    Math.round((e.clientX - rect.left) * canvas.width / rect.width),
    Math.round((e.clientY - rect.top) * canvas.height / rect.height)
  ];
}
```

Keeping strokes as data is what made the next features cheap:

- **The eraser is a stroke too.** It's drawn with a different *composite mode*, which removes pixels instead of painting them:
  ```js
  function compositeFor(s) {
    return s.tool === 'eraser' ? 'destination-out' : 'source-over';
  }
  ```
  Redrawing replays strokes in order, so an eraser only removes ink drawn before it, exactly as it looked while drawing.
- **Undo and redo are two lists.** Undo moves the last stroke from `strokes` to `undone` and redraws; redo moves it back. Undoing an eraser stroke brings the erased ink back.
  ```js
  undone.push(strokes.pop());   // pop() removes the last item and returns it
  redraw();
  ```

## 3. Text that scales with the drawing (`board.html`, `style.css`)

Text boxes aren't pixels: they're editable HTML elements in a layer on top of the canvas. That makes them easy to edit and move, but they have to shrink and grow with the canvas, or they'd drift off the drawing on a smaller screen.

The position is a percentage of the board, and the font size uses **container units**: `cqw` is 1% of the board's width, so the text scales with the board without any resize code.

```js
function placeBox(box, t) {
  box.style.left = `${t.x / canvas.width * 100}%`;
  box.style.top = `${t.y / canvas.height * 100}%`;
  box.style.fontSize = `${t.size / canvas.width * 100}cqw`;
  box.style.color = t.color;
}
```

Each box is a `contenteditable="plaintext-only"` div, so the browser handles typing, selection and undo inside it, and pasted formatting is dropped.

## 4. "You have unsaved changes": waiting for a person like a server (`todos.html`)

Editing a to-do happens in a side panel. If you try to leave the panel with unsaved edits (close it, press Escape, or open another to-do), the page asks: Save, Discard or Cancel.

The interesting part is **waiting for the answer**. `await` normally waits for the server, but here it waits for a click. The dialog is wrapped in a Promise that resolves when the dialog closes:

```js
function askUnsaved() {
  return new Promise(resolve => {
    unsavedDialogEl.returnValue = '';   // Escape leaves this empty = "cancel"
    unsavedDialogEl.addEventListener('close', () => {
      resolve(unsavedDialogEl.returnValue);   // 'save', 'discard', 'cancel' or ''
    }, { once: true });
    unsavedDialogEl.showModal();
  });
}
```

Then the decision reads almost like English:

```js
async function confirmLeave() {
  if (!isDirty()) return true;               // nothing to lose: no dialog
  const choice = await askUnsaved();
  if (choice === 'save') return await saveOpen();   // leave only if the save worked
  if (choice === 'discard') return true;
  return false;                              // cancel: stay
}
```

`isDirty()` doesn't track keystrokes. It just compares the form with the last saved copy whenever it's asked.

**The awaits chain.** Clicking another to-do runs `requestOpen`, which waits on `confirmLeave`, which can wait on two very different things in a row: first a **person** (`await askUnsaved()`, for as long as you take to click), then the **server** (`await saveOpen()`). Each `async` function hands its result up to the one that awaited it:

```js
async function requestOpen(todo) {
  if (await confirmLeave()) openPanel(todo);   // true only if it's safe to leave
}
```

So if you choose Save and the server rejects it (say, a blank title), `saveOpen` returns `false`, `confirmLeave` returns `false`, and the panel stays open with your edits and the error. No step needs to know how the others work: each just waits for an answer.

## 5. What changed while I was waiting? (`todos.html`, `calendar.html`)

`await` pauses only the function it's in; the rest of the page keeps running. While a save is in flight, you can close the panel or open a different to-do. A bug I hit: the save finished, read `openTodo` again, and either crashed (`null`) or attached to-do A's data to to-do B.

The fix is to take a snapshot before the `await`, and check it afterwards:

```js
const openTodoId = openTodo._id;               // snapshot BEFORE the pause
const data = await api(url, { method: 'PUT', body: ... });
todos = todos.map(t => t._id === openTodoId ? data : t);   // the list always gets the save
if (openTodo !== null && openTodo._id === openTodoId) {
  openTodo = data;                             // the panel only if it still shows this to-do
}
```

The calendar uses the same idea: if you click "Next month" twice quickly, an older month's data arriving late is ignored instead of being drawn under the newer heading.

## 6. Building a month grid with `Date` (`calendar.html`)

There's no calendar library. Everything comes from one behavior of `new Date(year, month, day)`: **out-of-range values roll over** instead of failing.

```js
new Date(2026, 11, 0)    // "day 0 of December" = Nov 30
new Date(2026, 11, -1)   // Nov 29
new Date(2026, 12, 1)    // month 12 rolls into Jan 1, 2027
```

That gives everything the grid needs:

```js
const startWeekday = first.getDay();                          // 0 = Sunday
const daysInMonth = new Date(year, month + 1, 0).getDate();   // last day of this month
const cells = Math.ceil((startWeekday + daysInMonth) / 7) * 7; // whole weeks: 35 or 42
gridStart: new Date(year, month, 1 - startWeekday)            // the Sunday on or before the 1st
```

A detail that matters twice a year: each cell's date is built by adding **days** through the constructor, not by adding 24 hours in milliseconds. On daylight-saving days, a day is 23 or 25 hours long, and the millisecond version drifts off midnight.

Two smaller things in the same function:

- **The month's events and the to-dos load at the same time**, with `Promise.all`, instead of one after the other.
- **The URL follows the month** (`?month=2026-12`) through `history.replaceState`, which changes the address bar without reloading. Reloading keeps your place, and the home page can link straight to an event's month.

## 7. Dates vs. moments (to-dos, events, and the server)

There are two different kinds of time in this app, stored two different ways:

- **A to-do's due date is a day**, stored as text: `'2026-12-10'`. A day has no time zone, so there's nothing to convert, and the calendar matches it to a cell by comparing strings.
- **An event's start is a moment**, stored as a real `Date`. "3 PM in Oregon" is one exact moment. The browser, which knows the user's time zone, always sends `toISOString()`, so the server's own time zone never matters (the VM runs in UTC; my PC doesn't).

**Why not store local times?** A `Date`, in JavaScript or MongoDB, has no time zone at all. It's a single number, milliseconds since Jan 1, 1970 (UTC). "Stored as UTC" only describes how it's *written out* (`…T23:00:00.000Z`); the browser shows the same number as 3:00 PM here, or 6:00 PM in New York. The real alternative would be local time as text, like `'2026-12-10T15:00'`, and that breaks in three ways:

- **Whose 3 PM?** The same zone-less text became 23:00 UTC on my PC and 15:00 UTC on the VM, because each machine read it in its own zone.
- **Comparisons stop working.** The calendar's range query compares times. When the clocks fall back in November, 1:30 AM happens twice, so two different moments would be stored as the same text.
- **Traveling breaks it.** A 3 PM Oregon meeting should show as 6 PM when viewed from New York, and text would keep claiming 3 PM.

The one cost is all-day events: they're stored as local midnight, so viewed from another time zone they can appear on the neighboring day. That's why to-do due dates stay plain day text.

A trap I had to design around: `new Date('2026-12-10')` is midnight **UTC**, which is the evening *before* in Pacific time. Date-only strings are split and built as local dates instead.

**One overlap rule, used on both sides.** The calendar asks the server for every event that *overlaps* the visible weeks, so a trip from Nov 28 to Dec 2 still shows in December:

```js
// server (routes/events.js): starts before the range ends, and hasn't finished before it begins
if (to) filter.start = { $lt: to };
if (from) filter.$or = [
  { end: { $gte: from } },
  { end: null, start: { $gte: from } }   // no end: use the start
];
```

The browser then uses the same rule for each day cell, so multi-day events repeat across every day they cover:

```js
function coversDay(event, dayStart, dayEnd) {
  const eventDateStart = new Date(event.start);
  const eventDateEnd = new Date(event.end ?? event.start);
  return ((eventDateStart < dayEnd) && (eventDateEnd >= dayStart));
}
```

## 8. The server: small routes, one error handler (`server.js`, `routes/`)

Every route file follows the same pattern, so the interesting decisions are in a few places.

- **One error handler for the whole API.** Routes don't need their own `try`/`catch`: Express 5 forwards errors from `async` routes here, and Mongoose's validation errors become clean 400s instead of 500s.
  ```js
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: err.message });
  }
  ```
- **Allowlists for input.** Each route copies only the fields a client may set (`pickTodoFields`, `pickEventFields`), so a request can't set `_id` or `createdAt`, or sneak in a MongoDB operator like `$unset`.
- **"An event can't end before it starts" works even for partial updates.** A request that changes only `end` must still be compared with the `start` already stored. So the event PUT loads the document, applies the change, checks it, then saves, instead of updating in one step:
  ```js
  const event = await Event.findById(req.params.id);
  event.set(fields);
  if (endsBeforeStart(event)) return res.status(400).json({ error: 'End must not be before start' });
  await event.save();   // validates the whole document
  ```

## 9. Tests that talk to a real server (`test/`)

There are 64 automated tests, using Node's built-in test runner. They send real HTTP requests to a **separate test server** with its own database, so they never touch real data, and each file deletes what it created.

They check the error **messages**, not just the status codes, so a test can't pass for the wrong reason. They also check behavior that isn't written as an `if` anywhere, for example:

- a partial update leaves the other fields alone;
- a time sent with a `+02:00` offset comes back as the same moment in UTC;
- the date range includes an event that starts *before* the month but ends inside it, and excludes one that starts exactly at the end of the range.

The habit that made the tests trustworthy: break the code on purpose (remove a validator, flip a comparison), check that the right tests fail, then put it back.

---

## What's next

- **Links between items** (a board linked to the event and to-do it's about). It's designed, but parked for now.
- **Search** across boards, to-dos and events.
- **Polish**: the calendar's phone layout, touch testing, and the final deploy.
