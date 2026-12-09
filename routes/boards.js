const express = require('express');
const mongoose = require('mongoose');
const Board = require('../models/Board');

const router = express.Router();
const MAX_LIMIT = 50;

// Reject bad ids before they reach Mongo (otherwise Mongoose throws a CastError).
// allows for consistent and correct error messages if the id is garbage
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid board id' });
  }
  next();
});

// Only copy the fields a client is allowed to set.
// pass requests through function to protect against fields a user shouldn't mess with (and $ operators)
function pickBoardFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title;
  if (body.strokes !== undefined) fields.strokes = body.strokes;
  if (body.texts !== undefined) fields.texts = body.texts;
  return fields;
}

// GET /api/boards: list without strokes so it loads fast
// boards list page -- find() with no parameters gives all boards.
// just the title, creation and update time. loading strokes would cost many times more
router.get('/', async (req, res) => {
  let limit;
  if (req.query.limit !== undefined) {
    limit = Number(req.query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) return res.status(400).json({ error: 'Limit must be integer between 1 and 50' });
  }
  let query = Board.find() // builds a query, .select, .sort, and .limit build on it
    .select('title createdAt updatedAt')
    .sort({ updatedAt: -1}); // descending -- newest 
  if (limit) query = query.limit(limit);
  const boards = await query;
  res.json(boards); // convert boards array to JSON
});

// GET /api/boards/:id: one full board
// strokes and text included -- this is a single board.
router.get('/:id', async (req, res) => {
  const board = await Board.findById(req.params.id);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json(board);
});

// POST /api/boards: create a board
router.post('/', async (req, res) => {
  const board = await Board.create(pickBoardFields(req.body || {}));
  res.status(201).json(board);
});

// PUT /api/boards/:id: update title, strokes and/or texts (used by Save)
router.put('/:id', async (req, res) => {
  const fields = pickBoardFields(req.body || {});
  // check if request actually contains valid fields to make updates
  if (Object.keys(fields).length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }
  const board = await Board.findByIdAndUpdate(
    req.params.id,
    fields,
    { returnDocument: 'after', runValidators: true }
  );
  // looks like replaceable error handling, but a missing board returns null and doesn't throw, 
  // so this route still needs to handle it.
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json(board);
});

// DELETE /api/boards/:id
// TODO (Week 10): also delete this board's links.
router.delete('/:id', async (req, res) => {
  const board = await Board.findByIdAndDelete(req.params.id);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json({ deleted: board._id });
});

module.exports = router;
