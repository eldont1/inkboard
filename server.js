// load env variables, express and mongoose.
require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');

// create express app
const app = express();
// check request header for application/json. skip requests without
// correct body (JSON), or those exceeding 5mb
app.use(express.json({ limit: '5mb' }));
// serve files from public/, unmatched requests fall to routes below
app.use(express.static('public'));

// parameters passed by position, so unused ones are still necessary here
app.get('/api/hello', (req, res) => {
  res.json({ message: 'hello from Inkboard' });
});

// load boards.js route and get the router it exports to attach the /api/boards path
app.use('/api/boards', require('./routes/boards'));
// load todos.js route and get the router it exports to attach the /api/todos path
app.use('/api/todos', require('./routes/todos'));
// load events.js route and get the router it exports to attach the /api/events path
app.use('/api/events', require('./routes/events'));

// Any other /api route is a 404 in JSON, not an HTML page
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// express needs all 4 params to treat this as an error handler
app.use((err, _req, res, _next) => {

  // Client mistakes: bad data
  if (err.name === 'ValidationError' || err.name === 'CastError') {
    return res.status(400).json({ error: err.message });
  }

  // Client mistake: breaks a unique index (e.g. a duplicate link)
  if (err.code === 11000) {
    return res.status(409).json({ error: 'That already exists' });
  }

  // Errors that carry their own status (bad JSON → 400, too large → 413), or anything else → 500
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Server error' : err.message });
});

// empty string returned doesn't count as truthy, will use 3000 in that case
const port = process.env.PORT || 3000;

// connect to mongo, exit with 1 and log error if failure
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('Connected to MongoDB');
    app.listen(port, () => console.log(`Inkboard listening on port ${port}`));
  })
  .catch(err => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
