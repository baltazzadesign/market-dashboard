import type { Instrumentation } from 'next';
import { measure } from './lib/measure';
export const onRequestError: Instrumentation.onRequestError = async (error) => {
  const digest = (error as { digest?: string } | null)?.digest || '';
  if (!digest.startsWith('NEXT_REDIRECT') && !digest.startsWith('NEXT_HTTP_ERROR_FALLBACK'))
    await measure('server');
};
