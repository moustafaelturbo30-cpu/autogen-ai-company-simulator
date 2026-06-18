const express = require('express');
const path = require('path');
const db = require('./database');

const app = express();
const PORT = process.env.PORT || 3000;

// View engine setup
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Static files
app.use(express.static(path.join(__dirname, 'public')));

// Routes
app.get('/', async (req, res) => {
  try {
    const countries = await db.getAllCountries();
    res.render('index', { countries });
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
});

app.get('/countries', async (req, res) => {
  try {
    const countries = await db.getAllCountries();
    res.render('countries', { countries });
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
});

app.get('/country/:id', async (req, res) => {
  try {
    const countryId = req.params.id;
    const country = await db.getCountryById(countryId);
    const dishes = await db.getDishesByCountryId(countryId);
    
    if (!country) {
      return res.status(404).send('Country not found');
    }

    res.render('country', { country, dishes });
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
});

app.get('/dish/:id', async (req, res) => {
  try {
    const dishId = req.params.id;
    const dish = await db.getDishById(dishId);
    
    if (!dish) {
      return res.status(404).send('Dish not found');
    }

    res.render('dish', { dish });
  } catch (err) {
    console.error(err);
    res.status(500).send('Internal Server Error');
  }
});

// API endpoints for potential future use
app.get('/api/countries', async (req, res) => {
  try {
    const countries = await db.getAllCountries();
    res.json(countries);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.get('/api/dishes', async (req, res) => {
  try {
    const dishes = await db.getAllDishes();
    res.json(dishes);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});