require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');

const app = express();
app.use(express.json({ limit: '5mb' }));
app.use(express.static('public'));

app.get('/api/hello', (req, res) => {
  res.json({ message: 'hello from Inkboard' });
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
