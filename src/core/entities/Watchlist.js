export class Watchlist {
  constructor({
    id,
    userId,
    pair,
    minSpreadPercentage,
    isActive = true,
    createdAt = new Date()
  }) {
    this.id = id;
    this.userId = userId;
    this.pair = pair;
    this.minSpreadPercentage = minSpreadPercentage;
    this.isActive = isActive;
    this.createdAt = createdAt;
  }

  validate() {
    const errors = [];
    if (!this.userId) {
      errors.push('User ID is required');
    }
    if (!this.pair) {
      errors.push('Pair is required');
    }
    if (this.minSpreadPercentage === undefined || this.minSpreadPercentage < 0) {
      errors.push('Minimum spread percentage must be zero or positive');
    }
    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join(', ')}`);
    }
    return true;
  }
}
