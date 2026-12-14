// MIT © 2026 DeepSeek Harness Team. Generated from src/core/ids.ts at 6337fc8. See LICENSE.
import { createHash } from 'node:crypto';
export function key(...values) {
    return createHash('sha256').update(JSON.stringify(values)).digest('hex').slice(0, 32);
}
