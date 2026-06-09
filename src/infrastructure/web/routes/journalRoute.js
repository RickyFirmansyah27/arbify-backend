import { Hono } from 'hono';
import { JournalController } from '../../../adapters/controllers/JournalController.js';
import { requireAuth } from '../../middleware/authMiddleware.js';

export const journalRoute = new Hono();

// All journal routes require authentication
journalRoute.use('*', requireAuth);

journalRoute.post('/', JournalController.addEntry);
journalRoute.get('/', JournalController.getEntries);
journalRoute.get('/stats', JournalController.getStats);
journalRoute.delete('/:id', JournalController.deleteEntry);
