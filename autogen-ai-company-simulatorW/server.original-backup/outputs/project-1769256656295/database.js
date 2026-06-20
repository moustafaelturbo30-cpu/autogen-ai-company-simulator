const sqlite3 = require('sqlite3').verbose();
const path = require('path');

// Connect to SQLite database
const dbPath = path.resolve(__dirname, 'data', 'restaurant.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('Error opening database:', err.message);
  } else {
    console.log('Connected to SQLite database.');
    initializeDatabase();
  }
});

function initializeDatabase() {
  // Create countries table
  db.run(`
    CREATE TABLE IF NOT EXISTS countries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      flag_url TEXT,
      arabic_name TEXT,
      display_order INTEGER DEFAULT 0,
      is_active BOOLEAN DEFAULT 1
    )
  `);

  // Create dishes table
  db.run(`
    CREATE TABLE IF NOT EXISTS dishes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      price REAL,
      image_url TEXT,
      country_id INTEGER,
      arabic_name TEXT,
      ingredients TEXT,
      cooking_time INTEGER,
      is_vegetarian BOOLEAN DEFAULT 0,
      is_spicy BOOLEAN DEFAULT 0,
      popularity_score INTEGER DEFAULT 0,
      validated_price BOOLEAN DEFAULT 0,
      FOREIGN KEY(country_id) REFERENCES countries(id)
    )
  `);

  // Create price audit table for tracking price changes
  db.run(`
    CREATE TABLE IF NOT EXISTS price_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dish_id INTEGER,
      old_price REAL,
      new_price REAL,
      changed_by TEXT,
      reason TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(dish_id) REFERENCES dishes(id)
    )
  `);

  // Insert sample data if tables are empty
  db.get("SELECT COUNT(*) as count FROM countries", (err, row) => {
    if (err) throw err;
    if (row.count === 0) {
      insertSampleData();
    }
  });
}

function insertSampleData() {
  const countries = [
    { 
      name: 'مصر', 
      arabic_name: 'مصر',
      description: 'المأكولات المصرية التقليدية الغنية بالتاريخ والنكهات الأصيلة.', 
      flag_url: '/images/flags/egypt.png',
      display_order: 1
    },
    { 
      name: 'السعودية', 
      arabic_name: 'السعودية',
      description: 'نخبة من الأطباق الخليجية والعربية ذات النكهات المميزة.', 
      flag_url: '/images/flags/saudi.png',
      display_order: 2
    },
    { 
      name: 'لبنان', 
      arabic_name: 'لبنان',
      description: 'نكهات شرقية مميزة ومتنوعة من أرض الأرز.', 
      flag_url: '/images/flags/lebanon.png',
      display_order: 3
    },
    { 
      name: 'سوريا', 
      arabic_name: 'سوريا',
      description: 'أطباق حلب ودمشق الأصيلة ذات التراث العريق.', 
      flag_url: '/images/flags/syria.png',
      display_order: 4
    },
    { 
      name: 'المغرب', 
      arabic_name: 'المغرب',
      description: 'نكهات مغربية متنوعة ومستعمرة بالأعشاب والتوابل.', 
      flag_url: '/images/flags/morocco.png',
      display_order: 5
    }
  ];

  const stmt = db.prepare("INSERT INTO countries (name, arabic_name, description, flag_url, display_order) VALUES (?, ?, ?, ?, ?)");
  countries.forEach(country => {
    stmt.run([country.name, country.arabic_name, country.description, country.flag_url, country.display_order]);
  });
  stmt.finalize();

  const dishes = [
    { 
      name: 'كشري', 
      arabic_name: 'كشري',
      description: 'طبق مصري شعبي يتكوّن من العدس والرز والمعكرونة والحمص والصلصة الحارة والبصل المقلي.', 
      price: 25.00, 
      image_url: '/images/dishes/koshary.jpg', 
      country_id: 1,
      ingredients: 'عدس، رز، معكرونة، حمص، بصل، صلصة طماطم',
      cooking_time: 30,
      is_vegetarian: 1,
      popularity_score: 95
    },
    { 
      name: 'فول مدمس', 
      arabic_name: 'فول مدمس',
      description: 'طبق مصري تقليدي يُقدّم على الفطور مع الزيت والليمون والكمون.', 
      price: 15.00, 
      image_url: '/images/dishes/foul.jpg', 
      country_id: 1,
      ingredients: 'فول، زيت زيتون، ليمون، كمون، ثوم',
      cooking_time: 240,
      is_vegetarian: 1,
      popularity_score: 88
    },
    { 
      name: 'كبسة لحم', 
      arabic_name: 'كبسة لحم',
      description: 'طبق سعودي رئيسي يُقدّم مع الأرز البسمتي واللحم والتوابل الخاصة.', 
      price: 85.00, 
      image_url: '/images/dishes/kabsa.jpg', 
      country_id: 2,
      ingredients: 'لحم ضأن، أرز بسمتي، بهارات كبسة، زبيب، لوز',
      cooking_time: 90,
      is_spicy: 1,
      popularity_score: 92
    },
    { 
      name: 'تبولة', 
      arabic_name: 'تبولة',
      description: 'سلطة لبنانية تقليدية من البقدونس والبرغل والنعناع.', 
      price: 35.00, 
      image_url: '/images/dishes/tabbouleh.jpg', 
      country_id: 3,
      ingredients: 'بقدونس، برغل، بصل، نعناع، طماطم، ليمون، زيت زيتون',
      cooking_time: 20,
      is_vegetarian: 1,
      popularity_score: 85
    },
    { 
      name: 'حريرة', 
      arabic_name: 'حريرة',
      description: 'حساء مغربي دافئ يُقدّم في رمضان، غني بالعدس والحمص واللحم.', 
      price: 20.00, 
      image_url: '/images/dishes/harira.jpg', 
      country_id: 5,
      ingredients: 'عدس، حمص، لحم، طماطم، أعشاب، توابل',
      cooking_time: 60,
      popularity_score: 78
    }
  ];

  const dishStmt = db.prepare("INSERT INTO dishes (name, arabic_name, description, price, image_url, country_id, ingredients, cooking_time, is_vegetarian, is_spicy, popularity_score) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
  dishes.forEach(dish => {
    dishStmt.run([
      dish.name, 
      dish.arabic_name, 
      dish.description, 
      dish.price, 
      dish.image_url, 
      dish.country_id,
      dish.ingredients,
      dish.cooking_time,
      dish.is_vegetarian || 0,
      dish.is_spicy || 0,
      dish.popularity_score
    ]);
  });
  dishStmt.finalize();

  console.log('Sample data inserted.');
}

// Database functions
function getAllCountries() {
  return new Promise((resolve, reject) => {
    db.all("SELECT * FROM countries WHERE is_active = 1 ORDER BY display_order ASC", [], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getCountryById(id) {
  return new Promise((resolve, reject) => {
    db.get("SELECT * FROM countries WHERE id = ? AND is_active = 1", [id], (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function getDishesByCountryId(countryId) {
  return new Promise((resolve, reject) => {
    db.all("SELECT * FROM dishes WHERE country_id = ?", [countryId], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

function getDishById(id) {
  return new Promise((resolve, reject) => {
    db.get(`
      SELECT d.*, c.name as country_name, c.arabic_name as country_arabic_name 
      FROM dishes d 
      JOIN countries c ON d.country_id = c.id 
      WHERE d.id = ?
    `, [id], (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function getAllDishes() {
  return new Promise((resolve, reject) => {
    db.all("SELECT * FROM dishes", [], (err, rows) => {
      if (err) reject(err);
      else resolve(rows);
    });
  });
}

// Price validation function (simplified version from advanced backend)
function validatePrice(dishId, currentPrice) {
  return new Promise((resolve, reject) => {
    db.get("SELECT * FROM dishes WHERE id = ?", [dishId], (err, dish) => {
      if (err) reject(err);
      
      // Simplified price validation algorithm
      let basePrice = 0;
      
      if (dish.ingredients) {
        const ingredientsCount = dish.ingredients.split(',').length;
        basePrice = ingredientsCount * 5;
      } else {
        basePrice = 20;
      }
      
      // Popularity adjustment
      const popularityAdjustment = dish.popularity_score ? 
        (dish.popularity_score / 100) * 0.5 : 0;
      
      const suggestedPrice = basePrice + popularityAdjustment;
      
      // ±15% validation range
      const minValidPrice = suggestedPrice * 0.85;
      const maxValidPrice = suggestedPrice * 1.15;
      
      const isValid = currentPrice >= minValidPrice && currentPrice <= maxValidPrice;
      
      resolve({
        isValid,
        suggestedPrice: parseFloat(suggestedPrice.toFixed(2)),
        marketAverage: parseFloat(suggestedPrice.toFixed(2)),
        currentPrice: currentPrice
      });
    });
  });
}

module.exports = {
  getAllCountries,
  getCountryById,
  getDishesByCountryId,
  getDishById,
  getAllDishes,
  validatePrice
};