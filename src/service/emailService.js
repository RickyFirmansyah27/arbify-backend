import { EmailGateway } from '../adapters/gateways/EmailGateway.js';

export const sendVerificationEmail = async (opts) => {
  return EmailGateway.sendVerificationEmail(opts);
};

export const sendUpgradeConfirmationEmail = async (opts) => {
  return EmailGateway.sendUpgradeConfirmationEmail(opts);
};

export const verifySmtpConnection = async () => {
  return EmailGateway.verifySmtpConnection();
};

