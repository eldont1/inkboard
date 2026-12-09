const express = require('express');
const mongoose = require('mongoose');
const Event = require('../models/Event');

const router = express.Router();
const MAX_LIMIT = 50;

router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid event id' });
  }
  next();
});

// Only copy the fields a client is allowed to set (same idea as pickTodoFields)
function pickEventFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title;
  if (body.start !== undefined) fields.start = body.start;
  if (body.end !== undefined) fields.end = body.end;
  if (body.allDay !== undefined) fields.allDay = body.allDay;
  if (body.description !== undefined) fields.description = body.description;
  return fields;
}

// The route check from the design discussion: an event can't end before it starts.
// Takes a Mongoose document, so start and end are already real Dates (or missing).
// Equal is allowed (a zero-length event).
function endsBeforeStart(event) {
  return event.start && event.end && event.end < event.start;
}

// Turn a ?from= / ?to= query value into a Date. undefined if missing, null if unreadable.
function parseQueryDate(value) {
  if (value === undefined) return undefined;
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date; // an invalid Date's time is NaN
}

// GET /api/events?from=...&to=...&limit=...: events that overlap that range, earliest first.
// All optional; with none, every event comes back.
// The browser should send full ISO strings (toISOString()), so the server's time zone never matters.
// limit: same rules as GET /api/boards. Safe to apply on the server here (unlike to-dos)
// because the sort by start puts the right events first.
router.get('/', async (req, res) => {
  const from = parseQueryDate(req.query.from);
  const to = parseQueryDate(req.query.to);
  if (from === null || to === null) {
    return res.status(400).json({ error: 'from and to must be valid dates' });
  }

  let limit;
  if (req.query.limit !== undefined) {
    limit = Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return res.status(400).json({ error: `Limit must be integer between 1 and ${MAX_LIMIT}` });
    }
  }

  const filter = {};
  // "overlaps the range" = starts before the range ends, and hasn't finished before it begins.
  // An event with no end counts as finished at its start.
  if (to) filter.start = { $lt: to };
  if (from) {
    filter.$or = [
      { end: { $gte: from } },                // has an end, and it's not before from
      { end: null, start: { $gte: from } }    // no end (null matches missing too): use start
    ];
  }

  let query = Event.find(filter).sort({ start: 1 });
  if (limit) query = query.limit(limit);
  const events = await query;
  res.json(events);
});

// GET /api/events/:id: one event
router.get('/:id', async (req, res) => {
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  res.json(event);
});

// POST /api/events: create an event
// new Event() + save() instead of Event.create(), so the end/start check can run
// on the cast Dates between building the document and saving it.
router.post('/', async (req, res) => {
  const event = new Event(pickEventFields(req.body || {}));
  if (endsBeforeStart(event)) {
    return res.status(400).json({ error: 'End must not be before start' });
  }
  await event.save(); // runs the schema validators; errors go to the error handler (400)
  res.status(201).json(event);
});

// PUT /api/events/:id: update an event
// Load, change, check, save (not findByIdAndUpdate): a request that only changes "end"
// still has to be compared with the start that's already stored.
router.put('/:id', async (req, res) => {
  const fields = pickEventFields(req.body || {});
  if (Object.keys(fields).length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }
  const event = await Event.findById(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });

  event.set(fields); // apply the changes in memory (null clears a field, e.g. end: null)
  if (endsBeforeStart(event)) {
    return res.status(400).json({ error: 'End must not be before start' });
  }
  await event.save(); // validates the WHOLE document, not just the changed fields
  res.json(event);
});

// DELETE /api/events/:id
// TODO (Week 10): also delete this event's links.
router.delete('/:id', async (req, res) => {
  const event = await Event.findByIdAndDelete(req.params.id);
  if (!event) return res.status(404).json({ error: 'Event not found' });
  res.json({ deleted: event._id });
});

module.exports = router;
