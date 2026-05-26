import { CreateRule, GetRules, GetRulesByUser, GetRuleById, UpdateRule, DeleteRule } from '../service/dbService.js';
import { RunBacktest } from '../service/ruleEngineService.js';
import { BaseResponse } from '../helper/baseResponse.js';
import { Logger } from '../helper/logger.js';

const log = Logger.with('RuleController');

export const RuleController = {
  getRules: async (c) => {
    try {
      const user = c.get('user');
      const userId = (user && user.id) ? user.id : 1;
      const rules = await GetRulesByUser(userId);
      return BaseResponse(c, 'Successfully retrieved rules', 'success', rules);
    } catch (err) {
      log.error(`Failed to get rules: ${err.message}`);
      return BaseResponse(c, 'Internal server error', 'internalServerError');
    }
  },

  getRuleById: async (c) => {
    try {
      const id = parseInt(c.req.param('id'), 10);
      if (isNaN(id)) {
        return BaseResponse(c, 'Invalid rule ID', 'badRequest');
      }
      const rule = await GetRuleById(id);
      if (!rule) {
        return BaseResponse(c, 'Rule not found', 'notFound');
      }
      return BaseResponse(c, 'Successfully retrieved rule', 'success', rule);
    } catch (err) {
      log.error(`Failed to get rule by ID: ${err.message}`);
      return BaseResponse(c, 'Internal server error', 'internalServerError');
    }
  },

  createRule: async (c) => {
    try {
      const user = c.get('user');
      const userId = (user && user.id) ? user.id : 1;
      const body = await c.req.json();
      if (!body.name || !body.symbol || !body.rule_type || body.threshold === undefined || body.time_window_hours === undefined) {
        return BaseResponse(c, 'Missing required fields (name, symbol, rule_type, threshold, time_window_hours)', 'badRequest');
      }

      // Gating: Free tier users can only create rules for BTC, ETH, SOL
      const allowedFreeCoins = ['btc', 'eth', 'sol', 'btcusdt', 'ethusdt', 'solusdt'];
      const userRole = user ? user.role : 'FREE';
      if (userRole === 'FREE' && !allowedFreeCoins.includes(body.symbol.toLowerCase())) {
        return BaseResponse(
          c,
          'Sebagai pengguna tier FREE, Anda hanya dapat membuat alert untuk koin BTC, ETH, dan SOL. Silakan tingkatkan akun Anda.',
          'forbidden'
        );
      }

      const validTypes = ['PRICE_DROP_PERCENT', 'PRICE_RISE_PERCENT', 'PRICE_ABOVE', 'PRICE_BELOW', 'SPREAD_ABOVE'];
      if (!validTypes.includes(body.rule_type)) {
        return BaseResponse(c, `Invalid rule type. Must be one of: ${validTypes.join(', ')}`, 'badRequest');
      }

      const result = await CreateRule(userId, {
        name: body.name,
        symbol: body.symbol.toLowerCase(),
        rule_type: body.rule_type,
        threshold: Number(body.threshold),
        time_window_hours: Number(body.time_window_hours),
        is_active: body.is_active !== undefined ? Number(body.is_active) : 1
      });

      const newId = result.lastInsertRowid ? Number(result.lastInsertRowid) : null;
      const createdRule = newId ? await GetRuleById(newId) : null;

      return BaseResponse(c, 'Rule created successfully', 'success', createdRule);
    } catch (err) {
      log.error(`Failed to create rule: ${err.message}`);
      return BaseResponse(c, 'Internal server error', 'internalServerError');
    }
  },

  updateRule: async (c) => {
    try {
      const id = parseInt(c.req.param('id'), 10);
      if (isNaN(id)) {
        return BaseResponse(c, 'Invalid rule ID', 'badRequest');
      }

      const existing = await GetRuleById(id);
      if (!existing) {
        return BaseResponse(c, 'Rule not found', 'notFound');
      }

      const body = await c.req.json();
      const name = body.name ?? existing.name;
      const symbol = (body.symbol ?? String(existing.symbol)).toLowerCase();
      const rule_type = body.rule_type ?? existing.rule_type;
      const threshold = body.threshold !== undefined ? Number(body.threshold) : existing.threshold;
      const time_window_hours = body.time_window_hours !== undefined ? Number(body.time_window_hours) : existing.time_window_hours;
      const is_active = body.is_active !== undefined ? Number(body.is_active) : existing.is_active;

      const validTypes = ['PRICE_DROP_PERCENT', 'PRICE_RISE_PERCENT', 'PRICE_ABOVE', 'PRICE_BELOW', 'SPREAD_ABOVE'];
      if (!validTypes.includes(rule_type)) {
        return BaseResponse(c, `Invalid rule type. Must be one of: ${validTypes.join(', ')}`, 'badRequest');
      }

      await UpdateRule(id, { name, symbol, rule_type, threshold, time_window_hours, is_active });
      const updatedRule = await GetRuleById(id);

      return BaseResponse(c, 'Rule updated successfully', 'success', updatedRule);
    } catch (err) {
      log.error(`Failed to update rule: ${err.message}`);
      return BaseResponse(c, 'Internal server error', 'internalServerError');
    }
  },

  deleteRule: async (c) => {
    try {
      const id = parseInt(c.req.param('id'), 10);
      if (isNaN(id)) {
        return BaseResponse(c, 'Invalid rule ID', 'badRequest');
      }

      const existing = await GetRuleById(id);
      if (!existing) {
        return BaseResponse(c, 'Rule not found', 'notFound');
      }

      await DeleteRule(id);
      return BaseResponse(c, 'Rule deleted successfully', 'success', { id });
    } catch (err) {
      log.error(`Failed to delete rule: ${err.message}`);
      return BaseResponse(c, 'Internal server error', 'internalServerError');
    }
  },

  runBacktest: async (c) => {
    try {
      const user = c.get('user') || { id: null, role: 'FREE' };
      const body = await c.req.json();
      const { rule_id, from, to } = body;

      if (!rule_id || !from || !to) {
        return BaseResponse(c, 'Missing required fields in body (rule_id, from, to)', 'badRequest');
      }

      const rule = await GetRuleById(Number(rule_id));
      if (!rule) {
        return BaseResponse(c, `Rule with ID ${rule_id} not found`, 'notFound');
      }

      // Gating 1: Free tier coin limitations
      const allowedFreeCoins = ['btc', 'eth', 'sol', 'btcusdt', 'ethusdt', 'solusdt'];
      const userRole = user.role || 'FREE';
      if (userRole === 'FREE' && !allowedFreeCoins.includes(rule.symbol.toLowerCase())) {
        return BaseResponse(
          c,
          'Sebagai pengguna tier FREE, Anda hanya dapat melakukan backtest untuk koin BTC, ETH, dan SOL. Silakan tingkatkan akun Anda.',
          'forbidden'
        );
      }

      // Gating 2: Date range limitations based on tier (Free: 3 days, Starter: 7 days, Pro/Elite: 30 days)
      const fromTime = new Date(from).getTime();
      const toTime = new Date(to).getTime();
      const diffDays = (toTime - fromTime) / (1000 * 60 * 60 * 24);

      let maxDays = 3;
      if (userRole === 'STARTER') maxDays = 7;
      else if (userRole === 'PRO' || userRole === 'ELITE') maxDays = 30;

      if (diffDays > maxDays) {
        return BaseResponse(
          c,
          `Sebagai pengguna tier ${userRole}, Anda hanya dapat melakukan backtest maksimal ${maxDays} hari. Silakan tingkatkan akun Anda untuk rentang simulasi yang lebih luas.`,
          'forbidden'
        );
      }

      const result = await RunBacktest(rule, from, to);
      return BaseResponse(c, 'Backtest executed successfully', 'success', result);
    } catch (err) {
      log.error(`Failed to run backtest: ${err.message}`);
      return BaseResponse(c, err.message.includes('Unsupported rule type') ? 'badRequest' : 'internalServerError', null, null, err.message);
    }
  }
};
