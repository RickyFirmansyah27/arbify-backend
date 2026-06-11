export class User {
  constructor({
    id,
    username,
    email,
    role = 'user',
    telegramChatId = null,
    apiKey = null,
    onboardingCompleted = false,
    hyperliquidFollowing = false,
    createdAt = new Date()
  }) {
    this.id = id;
    this.username = username;
    this.email = email;
    this.role = role;
    this.telegramChatId = telegramChatId;
    this.apiKey = apiKey;
    this.onboardingCompleted = onboardingCompleted;
    this.hyperliquidFollowing = hyperliquidFollowing;
    this.createdAt = createdAt;
  }

  validate() {
    const errors = [];
    if (!this.username) {
      errors.push('Username is required');
    }
    if (!this.email) {
      errors.push('Email is required');
    }
    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join(', ')}`);
    }
    return true;
  }
}
