/** Helper of the component tests: runs the automatic accessibility check on a rendered part and words what it finds. */
import axe, { type RunOptions, type Result } from 'axe-core';

export const WCAG_AA_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] as const;

export function formatAxeViolations(violations: readonly Result[]): string {
  return violations
    .map((v) => {
      const nodes = v.nodes
        .map((n) => `  - Target: ${n.target.join(', ')}\n    ${n.failureSummary ?? ''}`)
        .join('\n');
      return `[${v.id}] (${v.impact ?? 'unknown'}) ${v.help}\n  ${v.helpUrl}\n${nodes}`;
    })
    .join('\n\n');
}

/**
 * Runs an axe-core WCAG 2.0/2.1 Level A & AA audit on a rendered DOM container.
 * Note: CSS stylesheets/custom properties are not computed in jsdom, so `color-contrast`
 * is disabled here and verified mathematically against all canonical token pairs in `tokens.test.ts`.
 */
export async function runWcagAudit(
  container: Element,
  options?: { extraRules?: RunOptions['rules']; tags?: readonly string[] },
) {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: [...(options?.tags ?? WCAG_AA_TAGS)],
    },
    rules: {
      'color-contrast': { enabled: false },
      ...options?.extraRules,
    },
  });
  return results;
}

export async function expectNoWcagViolations(
  container: Element,
  options?: { extraRules?: RunOptions['rules']; tags?: readonly string[] },
): Promise<void> {
  const results = await runWcagAudit(container, options);
  if (results.violations.length > 0) {
    throw new Error(
      `Expected 0 WCAG AA accessibility violations, found ${results.violations.length}:\n\n${formatAxeViolations(results.violations)}`,
    );
  }
}
