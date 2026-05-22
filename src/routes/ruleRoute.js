import { Hono } from 'hono';
import { RuleController } from '../controllers/ruleController.js';

export const ruleRoute = new Hono();

ruleRoute.get('/', RuleController.getRules);
ruleRoute.get('/:id', RuleController.getRuleById);
ruleRoute.post('/', RuleController.createRule);
ruleRoute.put('/:id', RuleController.updateRule);
ruleRoute.delete('/:id', RuleController.deleteRule);
ruleRoute.post('/backtest', RuleController.runBacktest);
