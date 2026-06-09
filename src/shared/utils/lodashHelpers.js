import _ from 'lodash';

export const filterItems = (collection, predicate) => {
  return _.filter(collection, predicate);
};

export const sortItems = (collection, iteratees, orders) => {
  return _.orderBy(collection, iteratees, orders);
};

export const findItem = (collection, predicate) => {
  return _.find(collection, predicate);
};

export const mapItems = (collection, iteratee) => {
  return _.map(collection, iteratee);
};
