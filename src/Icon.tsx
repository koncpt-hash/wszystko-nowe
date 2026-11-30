import { ICONS, type IconName } from "./icons";

/** Ikona Phosphor w kolorze tekstu; `l` = 20 px (przyciski, panel), domyślnie 16 px. */
export default function Icon({ name, l }: { name: IconName | string; l?: boolean }) {
  const body = (ICONS as Record<string, string>)[name] ?? ICONS.wiecej;
  return (
    <svg className={`wn-i${l ? " l" : ""}`} viewBox="0 0 256 256" aria-hidden="true" focusable="false" dangerouslySetInnerHTML={{ __html: body }} />
  );
}
