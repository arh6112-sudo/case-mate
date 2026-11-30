import type { PhoneProfile } from '@/types/profiles';
import { applePhones } from './apple';
import { googlePhones, motorolaPhones, oneplusPhones, samsungPhones, sonyPhones, xiaomiPhones } from './android';

/** Built-in phone database. Add a brand file and spread it here; custom profiles are merged at runtime (data/registry.ts). */
export const builtinPhones: PhoneProfile[] = [
  ...applePhones,
  ...samsungPhones,
  ...googlePhones,
  ...xiaomiPhones,
  ...oneplusPhones,
  ...motorolaPhones,
  ...sonyPhones,
];

export const PHONE_BRANDS = ['Apple', 'Samsung', 'Google', 'Xiaomi', 'OnePlus', 'Motorola', 'Sony'] as const;
