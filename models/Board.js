const mongoose = require('mongoose');

// One pen or eraser stroke: a list of [x, y] points drawn in one motion.
const strokeSchema = new mongoose.Schema({
  tool: { type: String, enum: ['pen', 'eraser'], default: 'pen' },
  color: { type: String, default: '#222222' },
  width: { type: Number, min: 1, max: 50, default: 4 },
  points: { type: [[Number]], default: [] }
}, { _id: false });

// A typed text box placed on the board (used in Week 9).
const textSchema = new mongoose.Schema({
  x: { type: Number, required: true },
  y: { type: Number, required: true },
  text: { type: String, required: true },
  size: { type: Number, default: 20 },
  color: { type: String, default: '#222222' }
}, { _id: false });

const boardSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, default: 'Untitled' },
  strokes: { type: [strokeSchema], default: [] },
  texts: { type: [textSchema], default: [] }
}, { timestamps: true });

module.exports = mongoose.model('Board', boardSchema);
