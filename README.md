# Arbify Backend

[![Node.js CI](https://github.com/arbify/backend/actions/workflows/ci.yml/badge.svg)](https://github.com/arbify/backend/actions/workflows/ci.yml)

Real-time cryptocurrency arbitrage scanner backend.

## Development

### Install dependencies

```bash
npm install
```

### Run development server

```bash
npm run dev
```

### Run tests

Test suite runs with Node.js built-in test runner and in-memory SQLite:

```bash
npm test
```

To generate coverage report:

```bash
npm run test:coverage
```

### Run lint

```bash
npm run lint
```

### Environment

Copy `.env.example` to `.env` and fill in the values. For testing, a `.env.test` file is used automatically when running `npm test`.
