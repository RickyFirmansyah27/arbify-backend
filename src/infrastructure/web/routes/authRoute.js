import { Hono } from 'hono';
import { AuthController } from '../../../adapters/controllers/AuthController.js';
import { requireAuth, optionalAuth } from '../../middleware/authMiddleware.js';
import { strictRateLimiter } from '../../middleware/rateLimiter.js';
import { gmailOnly } from '../../middleware/gmailMiddleware.js';

export const authRoute = new Hono();

// BUG-12 fix: strict 5 req/min limit on sensitive auth endpoints (brute-force protection)
authRoute.post('/register', strictRateLimiter(), gmailOnly, AuthController.register);
authRoute.post('/login', strictRateLimiter(), AuthController.login);
authRoute.get('/me', requireAuth, AuthController.me);
authRoute.post('/upgrade', strictRateLimiter(), requireAuth, AuthController.upgrade);
authRoute.post('/telegram', requireAuth, AuthController.updateTelegramChatId);
authRoute.post('/apikey', requireAuth, AuthController.generateApiKey);
authRoute.post('/click', optionalAuth, AuthController.logClick);
authRoute.post('/onboarding-complete', requireAuth, AuthController.completeOnboarding);

// Email verification — public GET route (user clicks link from email)
authRoute.get('/verify-email/:token', AuthController.verifyEmail);

// Server-side logout — invalidates token via blacklist
authRoute.post('/logout', requireAuth, AuthController.logout);

// Password Reset — token expiry: 1 hour
authRoute.post('/forgot-password', strictRateLimiter(), AuthController.forgotPassword); // body: { email }
authRoute.post('/reset-password', strictRateLimiter(), AuthController.resetPassword); // body: { token, password }
