// The start of the port's rules.mjs. It holds one thing so far: the folder of the user's Copilot files, which the outbound
// check reads its list from (outbound.mjs, listPath).
import { homedir } from 'node:os';
import { join } from 'node:path';

// copilot-instructions.md in ~/.copilot is the user instruction file the pages give for the harness; no page read says that
// $COPILOT_HOME moves it. Nothing reads that file yet: listPath takes its folder.
export function targets(env, home = homedir()) {
  const logical = join(env.COPILOT_HOME || join(home, '.copilot'), 'copilot-instructions.md');
  return { path: logical, logical };
}
