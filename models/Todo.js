const mongoose = require('mongoose');

// Todo Schema
// currently no validation for correct calendar dates -- just format (YYYY-MM-DD)
const todoSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  done: { type: Boolean, default: false }, 
  dueDate: { type: String, match: [/^\d{4}-\d{2}-\d{2}$/, 'Due date must match the format YYYY-MM-DD'] }, 
  notes: { type: String, trim: true }
}, { timestamps: true});

module.exports = mongoose.model('Todo', todoSchema);