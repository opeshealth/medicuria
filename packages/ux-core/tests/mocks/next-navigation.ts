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
