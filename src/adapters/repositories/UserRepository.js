import * as QUERIES from '../../infrastructure/database/queries.js';
import { User } from '../../core/entities/User.js';

export class UserRepository {
  constructor(client) {
    this.client = client;
  }

  mapToEntity(row) {
    if (!row) {
      return null;
    }
    const user = new User({
      id: row.id,
      username: row.username,
      email: row.email,
      role: row.role,
      telegramChatId: row.telegram_chat_id,
      apiKey: row.api_key,
      onboardingCompleted: row.onboarding_completed === 1,
      hyperliquidFollowing: row.hyperliquid_following === 1,
      createdAt: row.created_at,
    });
    user.passwordHash = row.password_hash;
    user.emailVerified = row.email_verified === 1;
    user.emailVerificationToken = row.email_verification_token;
    user.emailVerificationExpires = row.email_verification_expires;
    user.passwordResetToken = row.password_reset_token;
    user.passwordResetExpires = row.password_reset_expires;
    return user;
  }

  async getById(id) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_ID,
      args: [id],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async getByUsername(username) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_USERNAME,
      args: [username],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async getByEmail(email) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_EMAIL,
      args: [email],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async getByApiKey(apiKey) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_API_KEY,
      args: [apiKey],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async create(username, email, passwordHash, role = 'FREE') {
    const createdAt = new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.INSERT_USER,
      args: [username, email, passwordHash, role, null, null, 0, createdAt],
    });
  }

  async createWithVerification({ username, email, passwordHash, token, expires }) {
    const createdAt = new Date().toISOString();
    const insertResult = await this.client.execute({
      sql: QUERIES.INSERT_USER,
      args: [username, email, passwordHash, 'FREE', null, null, 0, createdAt],
    });
    const userId = Number(insertResult.lastInsertRowid);
    await this.client.execute({
      sql: QUERIES.SET_EMAIL_VERIFICATION_TOKEN,
      args: [token, expires, userId],
    });
    return { userId };
  }

  async updateRole(id, role) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_USER_ROLE,
      args: [role, id],
    });
  }

  async updateTelegramChatId(id, telegramChatId) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_USER_TELEGRAM_CHAT_ID,
      args: [telegramChatId, id],
    });
  }

  async updateApiKey(id, apiKey) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_USER_API_KEY,
      args: [apiKey, id],
    });
  }

  async updateOnboardingCompleted(id, completed) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_USER_ONBOARDING_COMPLETED,
      args: [completed ? 1 : 0, id],
    });
  }

  async updateHyperliquidFollowing(id, following) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_USER_HYPERLIQUID_FOLLOWING,
      args: [following ? 1 : 0, id],
    });
  }

  async logAffiliateClick(userId, exchange, coin) {
    const clickedAt = new Date().toISOString();
    return await this.client.execute({
      sql: QUERIES.INSERT_AFFILIATE_CLICK,
      args: [userId || null, exchange, coin, clickedAt],
    });
  }

  async setEmailVerificationToken(userId, token, expiresAt) {
    return await this.client.execute({
      sql: QUERIES.SET_EMAIL_VERIFICATION_TOKEN,
      args: [token, expiresAt, userId],
    });
  }

  async getByVerificationToken(token) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_VERIFICATION_TOKEN,
      args: [token],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async markEmailVerified(userId) {
    return await this.client.execute({
      sql: QUERIES.MARK_EMAIL_VERIFIED,
      args: [userId],
    });
  }

  async setPasswordResetToken(email, token, expiresAt) {
    return await this.client.execute({
      sql: QUERIES.SET_PASSWORD_RESET_TOKEN,
      args: [token, expiresAt, email],
    });
  }

  async getByResetToken(token) {
    const res = await this.client.execute({
      sql: QUERIES.GET_USER_BY_RESET_TOKEN,
      args: [token],
    });
    return this.mapToEntity(res.rows[0]);
  }

  async clearPasswordResetToken(userId) {
    return await this.client.execute({
      sql: QUERIES.CLEAR_PASSWORD_RESET_TOKEN,
      args: [userId],
    });
  }

  async updatePasswordHash(userId, passwordHash) {
    return await this.client.execute({
      sql: QUERIES.UPDATE_PASSWORD_HASH,
      args: [passwordHash, userId],
    });
  }
}
