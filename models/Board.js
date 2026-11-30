const mongoose = require('mongoose');

// One pen or eraser stroke: a list of [x, y] points drawn in one motion.
// no ID -- saves about 40 bytes per stroke. This can add up.
const strokeSchema = new mongoose.Schema({
  tool: { type: String, enum: ['pen', 'eraser'], default: 'pen' },
  color: { type: String, default: '#222222' },
  width: { type: Number, min: 1, max: 50, default: 4 },
  points: { type: [[Number]], default: [] }
}, { _id: false });

// A typed text box placed on the board (used in Week 9).
// a required string will reject empty strings ''
const textSchema = new mongoose.Schema({
  x: { type: Number, required: true },
  y: { type: Number, required: true },
  text: { type: String, required: true },
  size: { type: Number, default: 20 },
  color: { type: String, default: '#222222' }
}, { _id: false });

// The board itself -- array of strokes and text
// default title only when document is created -- anything after that is required.
// POST {} gives default, POST {title: ' Board 1 '} is valid, POST {title: ''} is invalid (empty string)
const boardSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, default: 'Untitled' },
  strokes: { type: [strokeSchema], default: [] },
  texts: { type: [textSchema], default: [] }
}, { timestamps: true });
// timestamps: created at and updated at
// used in board list order, and last edited at on the cards

// create the model -- the schema attatched to the collection.
// every board is an instance
module.exports = mongoose.model('Board', boardSchema);
