export const LEVELS = [
  {
    name: "Gentle",
    reduction: 8,
    floor: -45,
    description: "A light touch for a little hiss.",
  },
  {
    name: "Balanced",
    reduction: 14,
    floor: -38,
    description: "Everyday cleanup. A natural starting point.",
  },
  {
    name: "Strong",
    reduction: 22,
    floor: -32,
    description: "More focus for fans, hiss, and room noise.",
  },
  {
    name: "Intense",
    reduction: 30,
    floor: -27,
    description: "Tackle persistent noise. Some voice detail may soften.",
  },
  {
    name: "Maximum",
    reduction: 40,
    floor: -23,
    description: "The deepest cleanup. Expect a more processed voice.",
  },
] as const;
export type Settings = { level: number; rumble: boolean; gate: boolean };
export function parseSettings(data: FormData): Settings {
  const raw = data.get("level");
  if (typeof raw !== "string" || !/^[1-5]$/.test(raw))
    throw new Error("Choose a cleanup level from 1 to 5.");
  for (const key of ["rumble", "gate"]) {
    if (!["true", "false"].includes(String(data.get(key))))
      throw new Error("Invalid cleanup options.");
  }
  return {
    level: Number(raw),
    rumble: data.get("rumble") === "true",
    gate: data.get("gate") === "true",
  };
}
export function buildFilter(settings: Settings): string {
  const preset = LEVELS[settings.level - 1];
  if (!preset) throw new Error("Invalid cleanup level.");
  const filters = [];
  if (settings.rumble) filters.push(`highpass=f=${70 + settings.level * 15}`);
  filters.push(`afftdn=nr=${preset.reduction}:nf=${preset.floor}:tn=0:gs=10`);
  if (settings.gate)
    filters.push(
      `agate=threshold=${(0.004 + settings.level * 0.003).toFixed(3)}:ratio=4:attack=10:release=250:range=0.08`,
    );
  return filters.join(",");
}
