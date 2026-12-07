/**
 * Tailwind and class merging utilities for React Native / NativeWind.
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Combines conditional class names and resolves Tailwind CSS class conflicts.
 *
 * @param inputs List of class strings, arrays, or conditional objects.
 * @returns Merged single string of class names.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
