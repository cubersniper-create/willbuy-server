require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { Pool } = require('pg');

const app = express();
app.use(cors());
app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

// 1. Получить все офферы
app.get('/api/offers', async (req, res) => {
  try {
    const offersResult = await pool.query('SELECT * FROM offers ORDER BY created_at DESC');
    const offers = offersResult.rows;

    for (let offer of offers) {
      const responsesResult = await pool.query('SELECT * FROM responses WHERE offer_id = $1', [offer.id]);
      offer.responses = responsesResult.rows;
      
      offer.productId = offer.product_id;
      offer.productTitle = offer.product_title;
      offer.customerName = offer.customer_name;
      offer.acceptedResponseId = offer.accepted_response_id;
    }
    res.json(offers);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка базы данных' });
  }
});

// 2. Создать новый оффер
app.post('/api/offers', async (req, res) => {
  const { telegramId, customerName, productId, productTitle, budget, days } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO offers (telegram_id, customer_name, product_id, product_title, budget, days) VALUES ($1, $2, $3, $4, $5, $6) RETURNING *',
      [telegramId, customerName, productId, productTitle, budget, days]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при создании оффера' });
  }
});

// 3. Добавить ответ продавца
app.post('/api/offers/:id/responses', async (req, res) => {
  const offerId = req.params.id;
  const { sellerTelegramId, sellerName, price } = req.body;
  try {
    const result = await pool.query(
      'INSERT INTO responses (offer_id, seller_telegram_id, seller_name, price) VALUES ($1, $2, $3, $4) RETURNING *',
      [offerId, sellerTelegramId, sellerName, price]
    );
    res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при ответе' });
  }
});

// 4. Принять ответ
app.post('/api/offers/:id/accept', async (req, res) => {
  const offerId = req.params.id;
  const { responseId } = req.body;
  try {
    await pool.query('UPDATE offers SET accepted_response_id = $1 WHERE id = $2', [responseId, offerId]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при принятии' });
  }
});

// 5. УДАЛИТЬ ответ
app.delete('/api/responses/:id', async (req, res) => {
  const responseId = req.params.id;
  try {
    await pool.query('DELETE FROM responses WHERE id = $1', [responseId]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при удалении ответа' });
  }
});

// 6. УДАЛИТЬ заявку
app.delete('/api/offers/:id', async (req, res) => {
  const offerId = req.params.id;
  try {
    await pool.query('DELETE FROM responses WHERE offer_id = $1', [offerId]);
    await pool.query('DELETE FROM offers WHERE id = $1', [offerId]);
    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при удалении заявки' });
  }
});

// 7. СТАТИСТИКА ДЛЯ АДМИНА
app.get('/api/stats', async (req, res) => {
  try {
    const offersStats = await pool.query('SELECT COUNT(*) as count, COALESCE(SUM(budget), 0) as sum FROM offers');
    const responsesStats = await pool.query('SELECT COUNT(*) as count, COALESCE(SUM(price), 0) as sum FROM responses');
    const dealsStats = await pool.query(`
      SELECT COUNT(*) as count, COALESCE(SUM(r.price), 0) as sum 
      FROM offers o 
      JOIN responses r ON o.accepted_response_id = r.id 
      WHERE o.accepted_response_id IS NOT NULL
    `);
    const recentOffers = await pool.query('SELECT product_title, budget, created_at FROM offers ORDER BY created_at DESC LIMIT 5');

    res.json({
      offers: { count: parseInt(offersStats.rows[0].count), sum: parseInt(offersStats.rows[0].sum) },
      responses: { count: parseInt(responsesStats.rows[0].count), sum: parseInt(responsesStats.rows[0].sum) },
      deals: { count: parseInt(dealsStats.rows[0].count), sum: parseInt(dealsStats.rows[0].sum) },
      recentOffers: recentOffers.rows
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Ошибка при получении статистики' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Сервер запущен на порту ${PORT}`);
});