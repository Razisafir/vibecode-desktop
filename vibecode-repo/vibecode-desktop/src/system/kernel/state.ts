/**
 * kernel/state.ts — Global state singleton for VibeCode.
 * Provides a type-safe central store consumed across all layers.
 */

import type { GlobalState, PerformanceMarker, PluginState } from './types';

class StateStore {
  private static instance: StateStore;
  private state: GlobalState;

  private constructor() {
    this.state = {
      booted: false,
      safeMode: false,
      devMode: false,
      performanceMarkers: [],
      pluginStates: {},
      activeWindowCount: 0,
    };
  }

  static getInstance(): StateStore {
    if (!StateStore.instance) {
      StateStore.instance = new StateStore();
    }
    return StateStore.instance;
  }

  get<K extends keyof GlobalState>(key: K): GlobalState[K] {
    return this.state[key];
  }

  set<K extends keyof GlobalState>(key: K, value: GlobalState[K]): void {
    this.state[key] = value;
  }

  addPerformanceMarker(marker: PerformanceMarker): void {
    this.state.performanceMarkers.push(marker);
  }

  setPluginState(pluginId: string, state: PluginState): void {
    this.state.pluginStates[pluginId] = state;
  }

  getPluginState(pluginId: string): PluginState | undefined {
    return this.state.pluginStates[pluginId];
  }

  snapshot(): Readonly<GlobalState> {
    return Object.freeze({ ...this.state });
  }

  reset(): void {
    this.state = {
      booted: false,
      safeMode: false,
      devMode: false,
      performanceMarkers: [],
      pluginStates: {},
      activeWindowCount: 0,
    };
  }
}

export const stateStore = StateStore.getInstance();
