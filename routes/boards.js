const express = require('express');
const mongoose = require('mongoose');
const Board = require('../models/Board');

const router = express.Router();

// Reject bad ids before they reach Mongo (otherwise Mongoose throws a CastError).
router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid board id' });
  }
  next();
});

// Only copy the fields a client is allowed to set.
function pickBoardFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title;
  if (body.strokes !== undefined) fields.strokes = body.strokes;
  if (body.texts !== undefined) fields.texts = body.texts;
  return fields;
}

// GET /api/boards: list without strokes so it loads fast
router.get('/', async (req, res) => {
  const boards = await Board.find()
    .select('title createdAt updatedAt')
    .sort({ updatedAt: -1 });
  res.json(boards);
});

// GET /api/boards/:id: one full board
router.get('/:id', async (req, res) => {
  const board = await Board.findById(req.params.id);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json(board);
});

// POST /api/boards: create a board
router.post('/', async (req, res) => {
  try {
    const board = await Board.create(pickBoardFields(req.body || {}));
    res.status(201).json(board);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// PUT /api/boards/:id: update title, strokes and/or texts (used by Save)
router.put('/:id', async (req, res) => {
  try {
    const board = await Board.findByIdAndUpdate(
      req.params.id,
      pickBoardFields(req.body || {}),
      { returnDocument: 'after', runValidators: true }
    );
    if (!board) return res.status(404).json({ error: 'Board not found' });
    res.json(board);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/boards/:id
// TODO (Week 10): also delete this board's links.
router.delete('/:id', async (req, res) => {
  const board = await Board.findByIdAndDelete(req.params.id);
  if (!board) return res.status(404).json({ error: 'Board not found' });
  res.json({ deleted: board._id });
});

module.exports = router;
