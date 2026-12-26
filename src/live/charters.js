import { StreamingCharter } from '../analysis/streaming.js';
import { FallbackCharter } from './fallback-charter.js';
/** The only place that knows where the main charter lives. `null` = not available, live mode then runs on the fallback. */
export const MainCharter = StreamingCharter;
export { FallbackCharter };
