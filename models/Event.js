const mongoose = require('mongoose');

// Event Schema (fields from README Part 3)
// start and end are real Dates (an exact moment), unlike a to-do's dueDate string,
// because timed events need a time of day as well as a date.
const eventSchema = new mongoose.Schema({
  title: { type: String, required: true, trim: true },
  start: { type: Date, required: true },
  end: { type: Date },
  allDay: { type: Boolean, default: false },
  description: { type: String, trim: true }
}, { timestamps: true });

module.exports = mongoose.model('Event', eventSchema);
