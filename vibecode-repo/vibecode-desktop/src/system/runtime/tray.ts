/**
 * runtime/tray.ts — System tray manager.
 * Fully inverted: NO imports from main/. Uses BrandingCallbacks for DI.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export interface BrandingCallbacks {
  getTooltip(): string;
  getIconPath(): string;
  onActivate(): void;
  onQuit(): void;
}

export class TrayManager implements Service {
  readonly name = 'TrayManager';
  readonly initPriority = InitPriority.LazyReady;

  private branding: BrandingCallbacks | null = null;
  private tray: unknown = null;

  setBranding(callbacks: BrandingCallbacks): void {
    this.branding = callbacks;
  }

  async init(): Promise<void> {
    if (!this.branding) {
      throw new Error('TrayManager: BrandingCallbacks must be set before init()');
    }
    // Tray creation deferred to Electron API integration
  }

  updateTooltip(): void {
    if (this.branding) {
      // Would call tray.setToolTip(this.branding.getTooltip())
    }
  }

  updateIcon(): void {
    if (this.branding) {
      // Would call tray.setImage(this.branding.getIconPath())
    }
  }

  async dispose(): Promise<void> {
    this.tray = null;
    this.branding = null;
  }
}
