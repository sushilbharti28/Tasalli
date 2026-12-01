import { ConflictException } from '@nestjs/common';

/** 409 with a machine-readable code the app can switch on. */
export function conflict(code: string, message: string) {
  return new ConflictException({ statusCode: 409, code, message });
}

/** 409 that also names the record it clashes with (e.g. the other medicine), so the app can open it. */
export function conflictWith(code: string, message: string, id: string) {
  return new ConflictException({ statusCode: 409, code, message, id });
}
