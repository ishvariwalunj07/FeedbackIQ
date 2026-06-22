const express = require('express');
const router = express.Router();
const alertsStore = require('../db/alertsStore');

// GET /api/alerts - Retrieve all alerts
router.get('/', (req, res) => {
  try {
    const rules = alertsStore.getRules();
    return res.json(rules);
  } catch (err) {
    console.error('[Alerts API] Error fetching alerts:', err.message);
    return res.status(500).json({ error: `Failed to fetch rules: ${err.message}` });
  }
});

// POST /api/alerts - Create alert rule
router.post('/', (req, res) => {
  try {
    const { keyword, severity, color } = req.body;

    if (!keyword || !keyword.trim()) {
      return res.status(400).json({ error: 'Alert keyword is required.' });
    }

    const newRule = alertsStore.addRule({
      keyword: keyword.trim(),
      severity: severity || 'medium',
      color: color || '#8B5CF6'
    });

    console.log(`[Alerts API] Alert rule created: keyword "${newRule.keyword}"`);
    return res.status(201).json(newRule);
  } catch (err) {
    console.error('[Alerts API] Error creating alert:', err.message);
    return res.status(500).json({ error: `Failed to create rule: ${err.message}` });
  }
});

// DELETE /api/alerts/:id - Delete alert rule
router.delete('/:id', (req, res) => {
  try {
    const { id } = req.params;
    const deleted = alertsStore.deleteRule(id);
    
    if (!deleted) {
      return res.status(404).json({ error: `Alert rule with ID "${id}" not found.` });
    }

    console.log(`[Alerts API] Alert rule deleted: ID ${id}`);
    return res.json({ success: true, id });
  } catch (err) {
    console.error('[Alerts API] Error deleting alert:', err.message);
    return res.status(500).json({ error: `Failed to delete rule: ${err.message}` });
  }
});

module.exports = router;
