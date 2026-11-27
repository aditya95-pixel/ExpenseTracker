import pino, { type LoggerOptions } from 'pino';
import { config } from './config.js';

// Structured JSON logs (one object per line) so a host like Render can search and filter them.
// Cookies and auth headers are redacted so session tokens never reach the logs.
export const loggerOptions: LoggerOptions = {
  level: config.LOG_LEVEL ?? (config.NODE_ENV === 'test' ? 'silent' : 'info'),
  redact: { paths: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'], censor: '[redacted]' },
};

export const logger = pino(loggerOptions);
