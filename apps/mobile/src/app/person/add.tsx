/** "Add someone" from Today (founder 1 Dec 2026): the same setup screens as the first time, for one more person. */
import React from 'react';
import { SetupFlow } from '@/app/setup';

export default function AddSomeone() {
  return <SetupFlow mode="add" />;
}
