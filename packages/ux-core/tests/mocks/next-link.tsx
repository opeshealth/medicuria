/** Stand-in for the Next.js link in component tests: a plain link without routing. */
import React from 'react';

export default function Link({
  href,
  children,
  ...props
}: {
  href: string | { pathname?: string };
  children: React.ReactNode;
  [key: string]: unknown;
}) {
  const resolved = typeof href === 'string' ? href : href?.pathname ?? '#';
  return React.createElement('a', { href: resolved, ...props }, children);
}
