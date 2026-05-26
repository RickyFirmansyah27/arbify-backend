import { Hono } from 'hono';
import { AuthController } from '../controllers/authController.js';
import { requireAuth, optionalAuth } from '../middleware/authMiddleware.js';

export const authRoute = new Hono();

authRoute.post('/register', AuthController.register);
authRoute.post('/login', AuthController.login);
authRoute.get('/me', requireAuth, AuthController.me);
authRoute.post('/upgrade', requireAuth, AuthController.upgrade);
authRoute.post('/telegram', requireAuth, AuthController.updateTelegramChatId);
authRoute.post('/apikey', requireAuth, AuthController.generateApiKey);
authRoute.post('/click', optionalAuth, AuthController.logClick);
authRoute.post('/onboarding-complete', requireAuth, AuthController.completeOnboarding);
