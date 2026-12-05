import { INestApplication, ValidationPipe } from '@nestjs/common';

/**
 * Website (founder 5 Dec 2026, web phase 1): the browser addresses allowed to call the API, from WEB_ORIGINS
 * (comma-separated, exact, e.g. "https://app.tasallicare.com"). Empty = no browser access (the phone app doesn't need it).
 */
export function webOrigins(raw = process.env.WEB_ORIGINS): string[] {
  return (raw ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
}

/** Shared by main.ts and the API tests so both run the same validation. */
export function configureApp(app: INestApplication) {
  const origins = webOrigins();
  if (origins.length) {
    app.enableCors({
      origin: origins,
      methods: ['GET', 'POST', 'PATCH', 'DELETE'],
      allowedHeaders: ['authorization', 'content-type'],
      maxAge: 600,
    });
  }
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      // Never echo submitted values (they may contain phone numbers) in error messages.
      validationError: { target: false, value: false },
    }),
  );
  app.enableShutdownHooks();
  return app;
}
