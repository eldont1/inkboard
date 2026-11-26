require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static('public'));

app.get('/api/hello', (req, res) => {
  res.json({ message: 'hello from Inkboard' });
});

app.use('/api/boards', require('./routes/boards'));

// Any other /api route is a 404 in JSON, not an HTML page
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Catch-all error handler (Express 5 forwards errors from async routes here)
app.use((err, req, res, next) => {
  console.error(err);
  const status = err.status || err.statusCode || 500;
  res.status(status).json({ error: status === 500 ? 'Server error' : err.message });
});

const port = process.env.PORT || 3000;

mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('Connected to MongoDB');
    app.listen(port, () => console.log(`Inkboard listening on port ${port}`));
  })
  .catch(err => {
    console.error('MongoDB connection error:', err.message);
    process.exit(1);
  });
