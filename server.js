require('dotenv').config();
const fs = require('fs');
const path = require('path');

// ensure data dir exists before db.js opens the sqlite file
if (!fs.existsSync(path.join(__dirname, 'data'))) {
  fs.mkdirSync(path.join(__dirname, 'data'));
}

const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: process.env.SESSION_SECRET || 'change-this-secret-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 8 } // 8 hours
}));

function requireLogin(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/admin/login');
}

function slugify(title) {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

// ---------- PUBLIC ROUTES ----------

app.get('/', (req, res) => {
  const articles = db.prepare('SELECT id, title, slug, excerpt, created_at FROM articles ORDER BY created_at DESC').all();
  res.render('index', { articles });
});

app.get('/article/:slug', (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE slug = ?').get(req.params.slug);
  if (!article) return res.status(404).render('404');
  res.render('article', { article });
});

// ---------- ADMIN AUTH ----------

app.get('/admin/login', (req, res) => {
  res.render('admin/login', { error: null });
});

app.post('/admin/login', (req, res) => {
  const { username, password } = req.body;
  const user = db.prepare('SELECT * FROM admin WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.render('admin/login', { error: 'Invalid username or password.' });
  }
  req.session.userId = user.id;
  req.session.username = user.username;
  res.redirect('/admin');
});

app.post('/admin/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/admin/login'));
});

// ---------- ADMIN DASHBOARD (protected) ----------

app.get('/admin', requireLogin, (req, res) => {
  const articles = db.prepare('SELECT id, title, slug, created_at, updated_at FROM articles ORDER BY created_at DESC').all();
  res.render('admin/dashboard', { articles, username: req.session.username });
});

app.get('/admin/new', requireLogin, (req, res) => {
  res.render('admin/edit', { article: null });
});

app.post('/admin/new', requireLogin, (req, res) => {
  const { title, excerpt, body } = req.body;
  const now = new Date().toISOString();
  let slug = slugify(title);
  const exists = db.prepare('SELECT id FROM articles WHERE slug = ?').get(slug);
  if (exists) slug = `${slug}-${Date.now()}`;
  db.prepare('INSERT INTO articles (title, slug, excerpt, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(title, slug, excerpt, body, now, now);
  res.redirect('/admin');
});

app.get('/admin/edit/:id', requireLogin, (req, res) => {
  const article = db.prepare('SELECT * FROM articles WHERE id = ?').get(req.params.id);
  if (!article) return res.status(404).send('Not found');
  res.render('admin/edit', { article });
});

app.post('/admin/edit/:id', requireLogin, (req, res) => {
  const { title, excerpt, body } = req.body;
  const now = new Date().toISOString();
  db.prepare('UPDATE articles SET title = ?, excerpt = ?, body = ?, updated_at = ? WHERE id = ?')
    .run(title, excerpt, body, now, req.params.id);
  res.redirect('/admin');
});

app.post('/admin/delete/:id', requireLogin, (req, res) => {
  db.prepare('DELETE FROM articles WHERE id = ?').run(req.params.id);
  res.redirect('/admin');
});

app.listen(PORT, () => {
  console.log(`Mutual funds blog running at http://localhost:${PORT}`);
});
