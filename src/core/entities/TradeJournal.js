export class TradeJournal {
  constructor({
    id,
    userId,
    pair,
    buyExchange,
    sellExchange,
    amount,
    buyPrice,
    sellPrice,
    fee = 0,
    netProfit = 0,
    notes = '',
    createdAt = new Date()
  }) {
    this.id = id;
    this.userId = userId;
    this.pair = pair;
    this.buyExchange = buyExchange;
    this.sellExchange = sellExchange;
    this.amount = amount;
    this.buyPrice = buyPrice;
    this.sellPrice = sellPrice;
    this.fee = fee;
    this.netProfit = netProfit;
    this.notes = notes;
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
    if (!this.buyExchange) {
      errors.push('Buy exchange is required');
    }
    if (!this.sellExchange) {
      errors.push('Sell exchange is required');
    }
    if (this.amount <= 0) {
      errors.push('Amount must be greater than zero');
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
