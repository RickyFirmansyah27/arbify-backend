const subscribers = new Map();

export const subscribe = (symbol, callback) => {
  const key = symbol.toLowerCase();

  if (!subscribers.has(key)) {
    subscribers.set(key, new Set());
  }

  subscribers.get(key).add(callback);
  return subscribers.get(key).size;
};

export const unsubscribe = (symbol, callback) => {
  const key = symbol.toLowerCase();

  if (!subscribers.has(key)) {
    return 0;
  }

  subscribers.get(key).delete(callback);
  return subscribers.get(key).size;
};

export const broadcast = (symbol, payload, onError) => {
  const key = symbol.toLowerCase();
  const handlers = subscribers.get(key);

  if (!handlers) {
    return;
  }
  if (handlers.size === 0) {
    return;
  }

  handlers.forEach((callback) => {
    try {
      callback(payload);
    } catch (error) {
      if (onError) {
        onError(error, key);
      }
    }
  });
};
