import { idOf, type PluginCopy, type UpdateStep, type Warning } from '@harnessia/core';

export type PlanUpdate = (
  plugin: string,
  copies: PluginCopy[],
) => UpdateStep[] | undefined;

/** Adds how to solve them to the warnings of plugins in several versions. */
export function addUpdates(warnings: Warning[], plan: PlanUpdate): Warning[] {
  return warnings.map((warning) => {
    const { plugin } = warning;
    const steps = plugin && plan(plugin.name, plugin.copies);
    if (!steps) return warning;
    // Another version or another copy is another update, which nobody has seen yet.
    const id = idOf(JSON.stringify([plugin.name, plugin.copies, steps]));
    return { ...warning, plugin: { ...plugin, update: { id, steps } } };
  });
}
