import { client as sharedClient, CloseDbClient } from './client.js';
import { RunMigration } from './migration.js';
import { UserRepository } from '../../adapters/repositories/UserRepository.js';
import { OrderRepository } from '../../adapters/repositories/OrderRepository.js';
import { WatchlistRepository } from '../../adapters/repositories/WatchlistRepository.js';
import { JournalRepository } from '../../adapters/repositories/JournalRepository.js';
import { TickRepository } from '../../adapters/repositories/TickRepository.js';

const userRepo = new UserRepository(sharedClient);
const orderRepo = new OrderRepository(sharedClient);
const watchlistRepo = new WatchlistRepository(sharedClient);
const journalRepo = new JournalRepository(sharedClient);
const tickRepo = new TickRepository(sharedClient);

export { CloseDbClient };

export const ClearRealtimeTicksStore = () => {
  tickRepo.clearRealtimeStore();
};

export const InsertTick = async (tick) => {
  return await tickRepo.insert(tick);
};

export const InsertTicksBatch = async (ticks) => {
  return await tickRepo.insertBatch(ticks);
};

export const RunMigrationWrapper = async () => {
  return await RunMigration(sharedClient);
};

export { RunMigrationWrapper as RunMigration };

export const InsertRealtimeTick = async (symbol, price, timestamp) => {
  return tickRepo.insertRealtime(symbol, price, timestamp);
};

export const ensurePrepopulatedTicks = async (symbol) => {
  return await tickRepo.ensurePrepopulated(symbol);
};

export const QueryHistoryTicks = async (symbol, durationSeconds = 86400) => {
  return await tickRepo.queryHistory(symbol, durationSeconds);
};

export const QueryLatestRealtimeTick = async (symbol) => {
  return tickRepo.queryLatestRealtime(symbol);
};

export const QueryDatabaseStats = async (symbol, windowSeconds = 172800) => {
  return await tickRepo.queryStats(symbol, windowSeconds);
};

export const QueryLedger = async (symbol = 'all', durationSeconds = 172800, page = 1, pageSize = 20) => {
  return await tickRepo.queryLedger(symbol, durationSeconds, page, pageSize);
};

export const DeleteOlderTicks = async (durationSeconds = 172800) => {
  return await tickRepo.deleteOlderThan(durationSeconds);
};

export const GetTicksForHeatmap = async (symbol, lookbackDays, buyExchange, sellExchange) => {
  return await tickRepo.getForHeatmap(symbol, lookbackDays, buyExchange, sellExchange);
};

export const GetBestTimeAnalytics = async (symbol, lookbackDays = 7) => {
  return await tickRepo.getBestTimeAnalytics(symbol, lookbackDays);
};

export const QueryLeaderboardRoutes = async (lookbackHours = 24) => {
  return await tickRepo.queryLeaderboardRoutes(lookbackHours);
};

export const QueryLeaderboardCoins = async (lookbackHours = 24) => {
  return await tickRepo.queryLeaderboardCoins(lookbackHours);
};

export const CreateUser = async (username, email, passwordHash, role = 'FREE') => {
  return await userRepo.create(username, email, passwordHash, role);
};

export const CreateUserWithVerification = async ({ username, email, passwordHash, token, expires }) => {
  return await userRepo.createWithVerification({ username, email, passwordHash, token, expires });
};

export const GetUserByUsername = async (username) => {
  const entity = await userRepo.getByUsername(username);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    email_verification_token: entity.emailVerificationToken,
    email_verification_expires: entity.emailVerificationExpires,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    onboarding_completed: entity.onboardingCompleted ? 1 : 0,
    created_at: entity.createdAt,
  };
};

export const GetUserByEmail = async (email) => {
  const entity = await userRepo.getByEmail(email);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    email_verification_token: entity.emailVerificationToken,
    email_verification_expires: entity.emailVerificationExpires,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    onboarding_completed: entity.onboardingCompleted ? 1 : 0,
    created_at: entity.createdAt,
  };
};

export const GetUserById = async (id) => {
  const entity = await userRepo.getById(id);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    email_verification_token: entity.emailVerificationToken,
    email_verification_expires: entity.emailVerificationExpires,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    onboarding_completed: entity.onboardingCompleted ? 1 : 0,
    created_at: entity.createdAt,
  };
};

export const GetUserByApiKey = async (apiKey) => {
  const entity = await userRepo.getByApiKey(apiKey);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    email_verification_token: entity.emailVerificationToken,
    email_verification_expires: entity.emailVerificationExpires,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    onboarding_completed: entity.onboardingCompleted ? 1 : 0,
    created_at: entity.createdAt,
  };
};

export const UpdateUserRole = async (id, role) => {
  return await userRepo.updateRole(id, role);
};

export const UpdateUserTelegramChatId = async (id, telegramChatId) => {
  return await userRepo.updateTelegramChatId(id, telegramChatId);
};

export const UpdateUserApiKey = async (id, apiKey) => {
  return await userRepo.updateApiKey(id, apiKey);
};

export const UpdateUserOnboardingCompleted = async (id, completed) => {
  return await userRepo.updateOnboardingCompleted(id, completed);
};

export const UpdateUserHyperliquidFollowing = async (id, following) => {
  return await userRepo.updateHyperliquidFollowing(id, following);
};

export const LogAffiliateClick = async (userId, exchange, coin) => {
  return await userRepo.logAffiliateClick(userId, exchange, coin);
};

export const AddWatchlistItem = async (userId, coin, thresholdScore = null) => {
  return await watchlistRepo.add(userId, coin, thresholdScore);
};

export const GetWatchlistByUser = async (userId) => {
  const entities = await watchlistRepo.getByUser(userId);
  return entities.map((item) => ({
    id: item.id,
    user_id: item.userId,
    coin: item.pair,
    threshold_score: item.minSpreadPercentage,
    created_at: item.createdAt,
  }));
};

export const DeleteWatchlistItem = async (userId, coin) => {
  return await watchlistRepo.delete(userId, coin);
};

export const UpdateWatchlistThreshold = async (userId, coin, threshold) => {
  return await watchlistRepo.updateThreshold(userId, coin, threshold);
};

export const AddTradeJournalEntry = async (userId, data) => {
  return await journalRepo.add(userId, data);
};

export const GetTradeJournalEntries = async (userId) => {
  const entities = await journalRepo.getByUser(userId);
  return entities.map((item) => ({
    id: item.id,
    user_id: item.userId,
    coin: item.pair,
    buy_exchange: item.buyExchange,
    sell_exchange: item.sellExchange,
    capital_idr: item.capitalIdr,
    actual_profit_idr: item.netProfit,
    executed_at: item.executedAt,
    notes: item.notes,
  }));
};

export const DeleteTradeJournalEntry = async (id, userId) => {
  return await journalRepo.delete(id, userId);
};

export const GetTradeJournalStats = async (userId) => {
  return await journalRepo.getStats(userId);
};

export const checkDbHealth = async () => {
  return await tickRepo.checkHealth();
};

export const CreateOrder = async ({ orderId, userId, username, tier, amount, status }) => {
  return await orderRepo.create({ orderId, userId, username, tier, amount, status });
};

export const GetOrderById = async (orderId) => {
  const entity = await orderRepo.getById(orderId);
  if (!entity) {
    return null;
  }
  return {
    order_id: entity.id,
    user_id: entity.userId,
    username: entity.username,
    tier: entity.tier,
    amount: entity.amount,
    status: entity.status,
    created_at: entity.createdAt,
  };
};

export const UpdateOrderStatus = async (orderId, status) => {
  return await orderRepo.updateStatus(orderId, status);
};

export const UpdateOrderProvider = async (orderId, provider) => {
  return await orderRepo.updateProvider(orderId, provider);
};

export const SetEmailVerificationToken = async (userId, token, expiresAt) => {
  return await userRepo.setEmailVerificationToken(userId, token, expiresAt);
};

export const GetUserByVerificationToken = async (token) => {
  const entity = await userRepo.getByVerificationToken(token);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    email_verification_token: entity.emailVerificationToken,
    email_verification_expires: entity.emailVerificationExpires,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    onboarding_completed: entity.onboardingCompleted ? 1 : 0,
    created_at: entity.createdAt,
  };
};

export const MarkEmailVerified = async (userId) => {
  return await userRepo.markEmailVerified(userId);
};

export const SetPasswordResetToken = async (email, token, expiresAt) => {
  return await userRepo.setPasswordResetToken(email, token, expiresAt);
};

export const GetUserByResetToken = async (token) => {
  const entity = await userRepo.getByResetToken(token);
  if (!entity) {
    return null;
  }
  return {
    id: entity.id,
    username: entity.username,
    email: entity.email,
    password_hash: entity.passwordHash,
    role: entity.role,
    email_verified: entity.emailVerified ? 1 : 0,
    telegram_chat_id: entity.telegramChatId,
    api_key: entity.apiKey,
    password_reset_token: entity.passwordResetToken,
    password_reset_expires: entity.passwordResetExpires,
    created_at: entity.createdAt,
  };
};

export const ClearPasswordResetToken = async (userId) => {
  return await userRepo.clearPasswordResetToken(userId);
};

export const UpdatePasswordHash = async (userId, passwordHash) => {
  return await userRepo.updatePasswordHash(userId, passwordHash);
};
