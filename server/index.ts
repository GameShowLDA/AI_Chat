import cors from 'cors';
import express from 'express';
import { router } from './api/routes.js';
import { env } from './config/env.js';
import { errorHandler } from './middleware/errors.js';
import { requestLogger } from './middleware/logger.js';

const app = express();

app.use(cors({ origin: ['http://127.0.0.1:5173', 'http://localhost:5173'] }));
app.use(express.json({ limit: '2mb' }));
app.use(requestLogger);
app.use('/local-api', router);
app.use(errorHandler);

const server = app.listen(env.port, '127.0.0.1', () => {
  console.info(`Ollama Studio API запущен: http://127.0.0.1:${env.port}/local-api`);
});

server.on('error', (error: NodeJS.ErrnoException) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Порт ${env.port} уже занят. Закройте другой экземпляр Ollama Studio и попробуйте снова.`);
  } else {
    console.error(`Не удалось запустить сервер Ollama Studio: ${error.message}`);
  }
  process.exit(1);
});

process.on('unhandledRejection', (error) => {
  console.error('Необработанная ошибка сервера:', error);
});

process.on('uncaughtException', (error) => {
  console.error('Критическая ошибка сервера:', error.message);
});
