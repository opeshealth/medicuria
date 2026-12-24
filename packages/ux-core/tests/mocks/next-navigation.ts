/** Stand-in for the Next.js router in component tests: it goes nowhere and records the calls. */
import { vi } from 'vitest';

export const useRouter = () => ({
  refresh: vi.fn(),
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  prefetch: vi.fn(),
});

export const usePathname = () => '/workforce';

export const useSearchParams = () => new URLSearchParams();
