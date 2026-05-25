/**
 * runtime/menu.ts — Application menu manager.
 */

import type { Service } from '../kernel/types';
import { InitPriority } from '../kernel/types';

export interface MenuItem {
  label: string;
  accelerator?: string;
  click?: () => void;
  submenu?: MenuItem[];
  type?: 'normal' | 'separator' | 'checkbox' | 'radio';
}

export class MenuManager implements Service {
  readonly name = 'MenuManager';
  readonly initPriority = InitPriority.LazyReady;

  private menuItems: MenuItem[] = [];

  async init(): Promise<void> {
    this.menuItems = this.buildDefaultMenu();
  }

  private buildDefaultMenu(): MenuItem[] {
    return [
      {
        label: 'File',
        submenu: [
          { label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N' },
          { label: 'Open Folder…', accelerator: 'CmdOrCtrl+O' },
          { type: 'separator' },
          { label: 'Quit', accelerator: 'CmdOrCtrl+Q' },
        ],
      },
      {
        label: 'View',
        submenu: [
          { label: 'Toggle Developer Tools', accelerator: 'CmdOrCtrl+Shift+I' },
          { label: 'Reload', accelerator: 'CmdOrCtrl+R' },
        ],
      },
    ];
  }

  setMenu(items: MenuItem[]): void {
    this.menuItems = items;
  }

  getMenu(): MenuItem[] {
    return this.menuItems;
  }

  async dispose(): Promise<void> {
    this.menuItems = [];
  }
}
