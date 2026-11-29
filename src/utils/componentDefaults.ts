import { Rotation } from "@/engine/types";

/**
 * Returns the default canvas & library rotation (0 = 0°, 1 = 90° CW, 2 = 180°, 3 = 270° CW)
 * for each component category:
 * - Other & junction: pins left & right (rotation 1)
 * - Power Source: pin at bottom (rotation 2 for single-sided sources)
 * - Switch & button: pins left & right, circle/actuator on top (rotation 1)
 * - Loads & Indicators: pins left & right (rotation 1)
 * - Relay & Timer Coil: pins left & right (rotation 1)
 * - Auxiliary Contacts: pins left & right, NO contact gap on top (rotation 1)
 * - Power Contactor: pins top & bottom (rotation 0)
 * - Electric Motor: pins on top (rotation 0)
 */
export function getDefaultComponentRotation(
  componentId: string,
  category?: string
): Rotation {
  const cid = (componentId || "").toLowerCase();
  const cat = (category || "").toLowerCase();

  // Text & 4-way/dot junctions keep upright orientation
  if (cid === "text" || cid === "junctiondot" || cid === "junction4p") {
    return 0;
  }

  // Power Sources: single-sided power sources point pin DOWN (180°)
  if (cat === "sources") {
    if (cid.startsWith("source")) {
      return 2;
    }
    return 0;
  }

  // Power Contactors: pins top & bottom
  if (cat === "contactors") {
    return 0;
  }

  // Electric Motors: pins on top
  if (cat === "motors") {
    return 0;
  }

  // Horizontal default (90° CW):
  // - Other & junction
  // - Switch & button (actuator/circle rotates from left -> top)
  // - Loads & Indicators
  // - Relay & Timer Coils
  // - Auxiliary Contacts (NO contact gap rotates from left -> top)
  if (
    cat === "others" ||
    cat === "switches" ||
    cat === "loads" ||
    cat === "coils" ||
    cat === "auxiliaries"
  ) {
    return 1;
  }

  return 0;
}
