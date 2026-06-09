import { describe, it } from 'node:test';
import { strict as assert } from 'node:assert';
import { ValidationError, UnauthorizedError, ForbiddenError, NotFoundError } from '../../src/shared/utils/customErrors.js';
import { successResponse, errorResponse } from '../../src/shared/utils/baseResponse.js';
import { filterItems, sortItems, findItem, mapItems } from '../../src/shared/utils/lodashHelpers.js';

describe('Shared Utils Tests', () => {
  describe('Custom Errors', () => {
    it('ValidationError properties', () => {
      const error = new ValidationError('Invalid data');
      assert.equal(error.message, 'Invalid data');
      assert.equal(error.statusCode, 400);
      assert.equal(error.name, 'ValidationError');
    });

    it('UnauthorizedError properties', () => {
      const error = new UnauthorizedError();
      assert.equal(error.message, 'Unauthorized access');
      assert.equal(error.statusCode, 401);
    });

    it('ForbiddenError properties', () => {
      const error = new ForbiddenError();
      assert.equal(error.message, 'Forbidden access');
      assert.equal(error.statusCode, 403);
    });

    it('NotFoundError properties', () => {
      const error = new NotFoundError();
      assert.equal(error.message, 'Resource not found');
      assert.equal(error.statusCode, 404);
    });
  });

  describe('Base Response', () => {
    it('successResponse returns formatted payload', () => {
      const data = { id: 1 };
      const response = successResponse(data, 'Loaded');
      assert.equal(response.success, true);
      assert.equal(response.message, 'Loaded');
      assert.deepEqual(response.data, data);
    });

    it('errorResponse returns formatted payload without errors object', () => {
      const response = errorResponse('Failed', 400);
      assert.equal(response.success, false);
      assert.equal(response.message, 'Failed');
      assert.equal(response.statusCode, 400);
      assert.equal(response.errors, undefined);
    });

    it('errorResponse returns formatted payload with errors object', () => {
      const errors = { email: 'invalid' };
      const response = errorResponse('Failed', 400, errors);
      assert.equal(response.success, false);
      assert.equal(response.message, 'Failed');
      assert.equal(response.statusCode, 400);
      assert.deepEqual(response.errors, errors);
    });
  });

  describe('Lodash Helpers', () => {
    const list = [
      { id: 1, name: 'Alice', role: 'admin' },
      { id: 2, name: 'Bob', role: 'user' },
      { id: 3, name: 'Charlie', role: 'user' }
    ];

    it('filterItems filters by role', () => {
      const res = filterItems(list, { role: 'user' });
      assert.equal(res.length, 2);
      assert.equal(res[0].name, 'Bob');
    });

    it('sortItems orders list descending by id', () => {
      const res = sortItems(list, ['id'], ['desc']);
      assert.equal(res[0].id, 3);
    });

    it('findItem locates item by id', () => {
      const res = findItem(list, { id: 2 });
      assert.equal(res.name, 'Bob');
    });

    it('mapItems extracts names', () => {
      const res = mapItems(list, 'name');
      assert.deepEqual(res, ['Alice', 'Bob', 'Charlie']);
    });
  });
});
