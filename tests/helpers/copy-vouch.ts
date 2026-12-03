// Copyright 2026 Nessprim Karol Kozer
// SPDX-License-Identifier: Apache-2.0
import type { CopyVouch } from '../../src/adapter/codex/settings/codex-check.ts';
import type { DirectoryReader } from '../../src/ports/directory-reader.ts';
import { COPY_NODE } from './fixed-invocation.ts';

/** Every path a file: a copy a test names is there, as one `forWriting()` placed would be (WR10). */
export const EVERY_FILE: DirectoryReader = {
  kindOf: async () => 'file',
  list: async () => [],
  modifiedAt: async () => 0,
};

/** What `codexCheckState` holds a copy to in a test whose copies are fictional: there, with `COPY_NODE` as this run's Node. */
export const VOUCHED: CopyVouch = { directories: EVERY_FILE, node: COPY_NODE };
