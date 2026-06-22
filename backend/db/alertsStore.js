const alertsMap = new Map();

function getRules() {
  return Array.from(alertsMap.values());
}

function addRule(rule) {
  const id = rule.id || Math.random().toString(36).substring(2, 9);
  const newRule = {
    id,
    keyword: rule.keyword,
    severity: rule.severity || 'medium',
    color: rule.color || '#8B5CF6'
  };
  alertsMap.set(id, newRule);
  return newRule;
}

function deleteRule(id) {
  return alertsMap.delete(id);
}

module.exports = {
  getRules,
  addRule,
  deleteRule
};
