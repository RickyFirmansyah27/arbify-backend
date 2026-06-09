export class Order {
  constructor({
    id,
    userId,
    amount,
    currency = 'IDR',
    status = 'pending',
    paymentMethod,
    createdAt = new Date(),
    completedAt = null
  }) {
    this.id = id;
    this.userId = userId;
    this.amount = amount;
    this.currency = currency;
    this.status = status;
    this.paymentMethod = paymentMethod;
    this.createdAt = createdAt;
    this.completedAt = completedAt;
  }

  validate() {
    const errors = [];
    if (!this.userId) {
      errors.push('User ID is required');
    }
    if (this.amount <= 0) {
      errors.push('Amount must be greater than zero');
    }
    if (!this.paymentMethod) {
      errors.push('Payment method is required');
    }
    if (errors.length > 0) {
      throw new Error(`Validation failed: ${errors.join(', ')}`);
    }
    return true;
  }
}
