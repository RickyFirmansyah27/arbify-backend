export const getMetricStats = (values, decimals = 4, filterPositive = false) => {
  const valid = values.filter((value) => {
    return value !== null && value !== undefined && (!filterPositive || value > 0);
  });
  if (valid.length === 0) {
    return { average: 0, sources: 0 };
  }
  const sum = valid.reduce((accumulator, currentValue) => {
    return accumulator + currentValue;
  }, 0);
  const average = sum / valid.length;
  return {
    average: Number(average.toFixed(decimals)),
    sources: valid.length,
  };
};


export const calculatePriceStats = (prices) => {
  const valid = prices.filter((price) => {
    return price !== null && price !== undefined;
  });
  if (valid.length === 0) {
    return { average: 0, spread: 0, spreadPct: 0, min: 0, max: 0, sources: 0 };
  }
  const max = Math.max(...valid);
  const min = Math.min(...valid);
  const sum = valid.reduce((accumulator, currentValue) => {
    return accumulator + currentValue;
  }, 0);
  const average = sum / valid.length;
  const spread = max - min;
  return {
    average: Number(average.toFixed(2)),
    spread: Number(spread.toFixed(2)),
    spreadPct: Number(((spread / average) * 100).toFixed(4)),
    min: Number(min.toFixed(2)),
    max: Number(max.toFixed(2)),
    sources: valid.length,
  };
};
