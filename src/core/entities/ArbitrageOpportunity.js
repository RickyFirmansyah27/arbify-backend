export class ArbitrageOpportunity {
  constructor({
    id,
    pair,
    buyExchange,
    sellExchange,
    buyPrice,
    sellPrice,
    spreadPercentage,
    estimatedProfit,
    timestamp = new Date()
  }) {
    this.id = id;
    this.pair = pair;
    this.buyExchange = buyExchange;
    this.sellExchange = sellExchange;
    this.buyPrice = buyPrice;
    this.sellPrice = sellPrice;
    this.spreadPercentage = spreadPercentage;
    this.estimatedProfit = estimatedProfit;
    this.timestamp = timestamp;
  }

  validate() {
    const errors = [];
    if (!this.pair) {
      errors.push('Pair is required');
    }
    if (!this.buyExchange) {
      errors.push('Buy exchange is required');
    }
    if (!this.sellExchange) {
      errors.push('Sell exchange is required');
    }
    if (this.buyPrice <= 0) {
      errors.push('Buy price must be greater than zero');
    }
    if (this.sellPrice <= 0) {
      errors.push('Sell price must be greater than zero');
    }
    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join(', ')}`);
    }
    return true;
  }
}
