// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import { PINNED } from './plain-invocation.ts';

/** The command an installed agentwhy puts on the path: what a command printed for a person is written with by default. */
export const INSTALLED_COMMAND = 'agentwhy';

/**
 * How a person types agentwhy, from how this process runs (`AgentwhyInvocation.published`): `agentwhy` where it is
 * installed, `npx @agentwhy/cli` where it is not (`.ai/specs/2026-09-16-worth-running-every-day.md` R15b). A hook pins its
 * version so that nothing updates by itself; a command a person types once does not name one.
 */
export function typedInvocation(published: string): string {
  return PINNED.exec(published)?.[1]?.replace(/@$/, '') ?? published;
}
