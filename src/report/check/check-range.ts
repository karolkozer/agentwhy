// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
/** The range `check` reads where none is asked for. */
export const DEFAULT_RANGE = '7d';

/**
 * What a `check` command printed for a person ends with, so it reads the range this one did
 * (`.ai/specs/2026-09-16-worth-running-every-day.md` R15c): nothing over the default, which the command reads by itself.
 */
export function rangeFlag(asked: string): string {
  return asked === DEFAULT_RANGE ? '' : ` --since ${asked}`;
}
