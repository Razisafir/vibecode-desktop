/**
 * runtime/csp.ts — Content Security Policy management.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export class CspManager implements Service {
  readonly name = 'CspManager';
  readonly initPriority = InitPriority.Eager;

  private policies: Map<string, string> = new Map();

  async init(): Promise<void> {
    this.policies.set('default-src', "'self'");
    this.policies.set('script-src', "'self'");
    this.policies.set('style-src', "'self' 'unsafe-inline'");
  }

  setPolicy(directive: string, value: string): void {
    this.policies.set(directive, value);
  }

  getPolicy(directive: string): string | undefined {
    return this.policies.get(directive);
  }

  buildHeader(): string {
    return [...this.policies.entries()]
      .map(([dir, val]) => `${dir} ${val}`)
      .join('; ');
  }

  async dispose(): Promise<void> {
    this.policies.clear();
  }
}
