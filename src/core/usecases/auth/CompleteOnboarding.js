import { UpdateUserOnboardingCompleted } from '../../../infrastructure/database/dbService.js';
import { UnauthorizedError } from '../../../shared/utils/customErrors.js';

export const CompleteOnboarding = async ({ userId }) => {
  if (!userId) {
    throw new UnauthorizedError('Otorisasi diperlukan.');
  }

  await UpdateUserOnboardingCompleted(userId, 1);
  return { onboarding_completed: 1 };
};
