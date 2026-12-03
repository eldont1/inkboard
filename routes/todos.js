const express = require('express');
const mongoose = require('mongoose');
const Todo = require('../models/Todo');

const router = express.Router();

router.param('id', (req, res, next, id) => {
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ error: 'Invalid todo id' });
  }
  next();
});

// all of the fields a client is allowed to set.
// these are all of the currently defined fields, but those aren't the only ones that exist
// things like _id, createdAt, updatedAt, __v are still a part of the schema, and therefore need guarding
// $ update commands are blocked too
function pickTodoFields(body) {
  const fields = {};
  if (body.title !== undefined) fields.title = body.title;
  if (body.done !== undefined) fields.done = body.done;
  if (body.dueDate !== undefined) fields.dueDate = body.dueDate;
  if (body.notes !== undefined) fields.notes = body.notes;
  return fields;
}

// GET /api/todos: all todo items, sorted by nearest due date
// send every field (no .select()). to-do's are small, unlike boards with strokes
router.get('/', async (req, res) => {
  const filter = {};
  if (req.query.done === 'true') filter.done = true;
  if (req.query.done === 'false') filter.done = false;
  const todos = await Todo.find(filter).sort({ dueDate: 1 });
  res.json(todos);
});

// GET /api/todos/:id: one todo
router.get('/:id', async (req, res) => {
  const todo = await Todo.findById(req.params.id);
  if (!todo) return res.status(404).json({ error: 'Todo not found' });
  res.json(todo);
});

// POST /api/todos: create a todo item
router.post('/', async (req, res) => {
  const todo = await Todo.create(pickTodoFields(req.body || {}));
  res.status(201).json(todo);
});

// PUT /api/todos/:id: update todo item
router.put('/:id', async (req, res) => {
  const fields = pickTodoFields(req.body || {});
  // check if request actually contains valid fields to make updates
  if (Object.keys(fields).length === 0) {
    return res.status(400).json({ error: 'No fields to update' });
  }
  const todo = await Todo.findByIdAndUpdate(
    req.params.id,
    fields,
    { returnDocument: 'after', runValidators: true }
  );
  // missing todo returns null, this route needs to handle it
  if (!todo) return res.status(404).json({ error: 'Todo not found' });
  res.json(todo);
});

// DELETE /api/todos/:id
// TODO (Week 10): also delete this todo's links.
router.delete('/:id', async (req, res) => {
  const todo = await Todo.findByIdAndDelete(req.params.id);
  if (!todo) return res.status(404).json({ error: 'Todo not found'});
  res.json({ deleted: todo._id });
});

module.exports = router;